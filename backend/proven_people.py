"""PROVEN · everyone in a training clip.

The worker runs this on every short clip after it is uploaded (and goes back
through older clips), so a coach or athlete never waits when they open one:

1. Track everyone the pose model sees, join each person's pieces into one
   track (through occlusions), drop flickers, number them #1, #2 … left to
   right.
2. Convert each person to the 33-point layout the PROVEN Studio draws and
   measures (same as the phone engine), so any person can be analysed at once.
3. Faces: for athletes whose parents gave Face ID consent, match each
   person's face against that athlete's stored face data. No match, no
   consent or no face data = the person stays a number for the coach to name.
   Everything runs on this server; nothing goes to an outside service.

Face models (OpenCV Zoo, Apache-2.0): YuNet detector + SFace recogniser,
downloaded once into the model cache volume.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field

import numpy as np

MIN_SCORE = 0.3
# COCO-WholeBody (133) → MediaPipe Pose (33). -1 = not available.
_MP_FROM_COCO = [
    0,          # 0 nose
    1, 1, 1,    # 1-3 left eye inner/eye/outer
    2, 2, 2,    # 4-6 right eye inner/eye/outer
    3, 4,       # 7 left ear, 8 right ear
    -1, -1,     # 9-10 mouth
    5, 6,       # 11-12 shoulders
    7, 8,       # 13-14 elbows
    9, 10,      # 15-16 wrists
    111, 132,   # 17-18 pinky tips (left / right hand)
    99, 120,    # 19-20 index tips
    95, 116,    # 21-22 thumb tips
    11, 12,     # 23-24 hips
    13, 14,     # 25-26 knees
    15, 16,     # 27-28 ankles
    19, 22,     # 29-30 heels
    17, 20,     # 31-32 big toes (foot index)
]
L_HIP, R_HIP = 11, 12
HEAD = (0, 1, 2, 3, 4)


def to_mp33(kp: np.ndarray, sc: np.ndarray, w: float, h: float) -> list[float]:
    out: list[float] = []
    for c in _MP_FROM_COCO:
        if c < 0 or c >= len(kp):
            out.extend([0.0, 0.0, 0.0])
            continue
        s = float(sc[c])
        out.extend([round(float(kp[c][0]) / w, 4), round(float(kp[c][1]) / h, 4), round(min(1.0, max(0.0, s)), 2)])
    return out


def _centre(kp: np.ndarray, sc: np.ndarray):
    if sc[L_HIP] >= MIN_SCORE and sc[R_HIP] >= MIN_SCORE:
        return float((kp[L_HIP][0] + kp[R_HIP][0]) / 2), float((kp[L_HIP][1] + kp[R_HIP][1]) / 2)
    good = sc[:23] >= MIN_SCORE
    if good.sum() < 4:
        return None
    pts = kp[:23][good]
    return float(pts[:, 0].mean()), float(pts[:, 1].mean())


@dataclass
class Piece:
    members: dict = field(default_factory=dict)   # frame → person index
    centres: dict = field(default_factory=dict)   # frame → (x, y)

    @property
    def first(self) -> int: return min(self.members)

    @property
    def last(self) -> int: return max(self.members)

    def velocity(self, at: int, step: int):
        fs = sorted(self.centres)
        if len(fs) < 2:
            return 0.0, 0.0
        if step > 0:
            a, b = fs[max(0, len(fs) - 6)], fs[-1]
        else:
            a, b = fs[0], fs[min(len(fs) - 1, 5)]
        span = (b - a) or 1
        return (self.centres[b][0] - self.centres[a][0]) / span, (self.centres[b][1] - self.centres[a][1]) / span


def track_everyone(per_frame: list, w: float, fps: float) -> list[Piece]:
    """per_frame[f] = [(kp (N,2), sc (N,)), …]. Returns one Piece per person, biggest first."""
    n = len(per_frame)
    cents = [[_centre(kp, sc) for kp, sc in ps] for ps in per_frame]
    max_gap = max(1, int(round(fps * 0.5)))
    jump = w * 0.04
    pieces: list[Piece] = []
    for f in range(n):
        live = [p for p in pieces if f - p.last <= max_gap]
        pairs = []
        for pi, c in enumerate(cents[f]):
            if c is None:
                continue
            for ti, p in enumerate(live):
                lc = p.centres[p.last]
                gap = f - p.last
                d = ((c[0] - lc[0]) ** 2 + (c[1] - lc[1]) ** 2) ** 0.5
                if d <= jump + w * 0.006 * gap:
                    pairs.append((d, pi, ti))
        pairs.sort()
        up, ut = set(), set()
        for d, pi, ti in pairs:
            if pi in up or ti in ut:
                continue
            live[ti].members[f] = pi
            live[ti].centres[f] = cents[f][pi]
            up.add(pi)
            ut.add(ti)
        for pi, c in enumerate(cents[f]):
            if c is not None and pi not in up:
                p = Piece()
                p.members[f] = pi
                p.centres[f] = c
                pieces.append(p)

    # Join pieces of one person through occlusions: the next piece starts soon after, where they were heading.
    pieces.sort(key=lambda p: -len(p.members))
    taken: set[int] = set()
    people: list[Piece] = []
    for i, base in enumerate(pieces):
        if i in taken:
            continue
        taken.add(i)
        cur = Piece(dict(base.members), dict(base.centres))
        for step in (1, -1):
            for _ in range(40):
                edge = cur.last if step > 0 else cur.first
                vx, vy = cur.velocity(edge, step)
                ex, ey = cur.centres[edge]
                best, bd = -1, None
                for j, p in enumerate(pieces):
                    if j in taken:
                        continue
                    start = p.first if step > 0 else p.last
                    gap = (start - edge) * step
                    if gap < 1 or gap > fps * 0.8:
                        continue
                    if any(f in cur.members for f in p.members):
                        continue
                    sx, sy = p.centres[start]
                    d = ((sx - (ex + vx * gap * step)) ** 2 + (sy - (ey + vy * gap * step)) ** 2) ** 0.5
                    if d <= w * (0.05 + 0.01 * gap) and (bd is None or d < bd):
                        best, bd = j, d
                if best < 0:
                    break
                taken.add(best)
                cur.members.update(pieces[best].members)
                cur.centres.update(pieces[best].centres)
        people.append(cur)
    keep = max(8, int(n * 0.08))
    return [p for p in people if len(p.members) >= keep]


def build_people(per_frame: list, w: float, h: float, fps: float, model: str, max_fps: float = 30.0) -> list[dict]:
    """Numbered people (left → right), each with a Studio-ready track."""
    pieces = track_everyone(per_frame, w, fps)
    step = max(1, int(round(fps / max_fps))) if fps > max_fps * 1.2 else 1
    out_fps = fps / step
    idx = list(range(0, len(per_frame), step))
    rows = []
    for p in sorted(pieces, key=lambda q: float(np.mean([c[0] for c in q.centres.values()]))):
        frames = []
        for f in idx:
            pi = p.members.get(f)
            if pi is None:
                frames.append({'t': round(f / fps, 3), 'k': None})
            else:
                kp, sc = per_frame[f][pi]
                frames.append({'t': round(f / fps, 3), 'k': to_mp33(np.asarray(kp), np.asarray(sc), w, h)})
        got = [fr for fr in frames if fr['k']]
        rows.append({
            'members': p.members,
            'mean_x': float(np.mean([c[0] for c in p.centres.values()])) / w,
            'coverage': round(len(got) / max(1, len(frames)), 3),
            'first_t': got[0]['t'] if got else 0, 'last_t': got[-1]['t'] if got else 0,
            'track': {'fps': round(out_fps, 3), 'w': int(w), 'h': int(h), 'model': model, 'frames': frames},
        })
    for i, r in enumerate(rows):
        r['no'] = i + 1
    return rows


# ── faces ─────────────────────────────────────────────────────────────────
FACE_DIR = os.path.join(os.path.expanduser('~'), '.cache', 'rtmlib', 'faces')
_URLS = {
    'yunet.onnx': 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx',
    'sface.onnx': 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx',
}
FACE_MODEL = 'opencv-sface-2021dec'
MATCH = 0.42          # cosine similarity needed to name someone (SFace's own cut-off is 0.363)


class Faces:
    def __init__(self):
        import cv2
        import requests
        os.makedirs(FACE_DIR, exist_ok=True)
        for name, url in _URLS.items():
            path = os.path.join(FACE_DIR, name)
            if not os.path.exists(path) or os.path.getsize(path) < 100_000:
                r = requests.get(url, timeout=120)
                r.raise_for_status()
                if len(r.content) < 100_000:
                    raise RuntimeError(f'face model download looks wrong: {name}')
                with open(path, 'wb') as f:
                    f.write(r.content)
        self.cv2 = cv2
        self.det = cv2.FaceDetectorYN.create(os.path.join(FACE_DIR, 'yunet.onnx'), '', (320, 320), 0.7, 0.3, 50)
        self.rec = cv2.FaceRecognizerSF.create(os.path.join(FACE_DIR, 'sface.onnx'), '')

    def embed(self, img, box=None) -> np.ndarray | None:
        """Unit-length face descriptor of the biggest face in img (optionally inside box x0,y0,x1,y1)."""
        H, W = img.shape[:2]
        ox = oy = 0
        if box is not None:
            x0, y0, x1, y1 = [int(v) for v in box]
            x0, y0, x1, y1 = max(0, x0), max(0, y0), min(W, x1), min(H, y1)
            if x1 - x0 < 24 or y1 - y0 < 24:
                return None
            img, ox, oy = img[y0:y1, x0:x1], x0, y0
        h, w = img.shape[:2]
        self.det.setInputSize((w, h))
        _, faces = self.det.detect(img)
        if faces is None or not len(faces):
            return None
        f = max(faces, key=lambda r: r[2] * r[3])
        if f[2] < 20 or f[3] < 20:
            return None
        crop = self.rec.alignCrop(img, f)
        feat = self.rec.feature(crop).flatten().astype(np.float64)
        nrm = np.linalg.norm(feat)
        return feat / nrm if nrm > 0 else None


def head_box(kp: np.ndarray, sc: np.ndarray):
    """Square around the head from nose/eyes/ears, or None if the head isn't clear."""
    pts = [kp[i] for i in HEAD if sc[i] >= 0.5]
    if len(pts) < 3:
        return None
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    size = max(max(xs) - min(xs), max(ys) - min(ys)) * 2.4
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    if size < 30:
        return None
    return cx - size / 2, cy - size / 2, cx + size / 2, cy + size / 2


def person_faces(faces: Faces, path: str, per_frame: list, members: dict, samples: int = 8) -> list[np.ndarray]:
    """Face descriptors for one person from a few clear frames of the clip."""
    import cv2
    good = []
    for f, pi in members.items():
        kp, sc = per_frame[f][pi]
        b = head_box(np.asarray(kp), np.asarray(sc))
        if b:
            good.append((b[2] - b[0], f, b))
    if not good:
        return []
    good.sort(reverse=True)
    pick = sorted(good[: max(samples * 3, samples)], key=lambda g: g[1])
    pick = pick[:: max(1, len(pick) // samples)][:samples]
    cap = cv2.VideoCapture(path)
    out = []
    try:
        for _, f, b in pick:
            cap.set(cv2.CAP_PROP_POS_FRAMES, f)
            ok, img = cap.read()
            if not ok:
                continue
            e = faces.embed(img, b)
            if e is not None:
                out.append(e)
    finally:
        cap.release()
    return out


def match_people(person_embs: dict, refs: dict) -> dict:
    """person_embs: no → [desc]; refs: athlete_id → [desc]. Returns no → (athlete_id, score), one athlete per person."""
    cands = []
    for no, embs in person_embs.items():
        if not embs:
            continue
        for aid, rs in refs.items():
            if not rs:
                continue
            sims = [float(np.dot(e, r)) for e in embs for r in rs]
            # median of each sample's best match: one lucky frame can't name someone
            per = sorted(max(float(np.dot(e, r)) for r in rs) for e in embs)
            score = per[len(per) // 2]
            if score >= MATCH and max(sims) >= MATCH:
                cands.append((score, no, aid))
    cands.sort(reverse=True)
    out, used_p, used_a = {}, set(), set()
    for score, no, aid in cands:
        if no in used_p or aid in used_a:
            continue
        out[no] = (aid, round(score, 3))
        used_p.add(no)
        used_a.add(aid)
    return out
