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


BODY = list(range(17))


def _body(kp: np.ndarray, sc: np.ndarray):
    """Confident body points, the person's centre and size (px). None = too little of them seen."""
    kp, sc = np.asarray(kp, float), np.asarray(sc, float)
    good = sc[:17] >= MIN_SCORE
    if good.sum() < 4:
        return None
    pts = kp[:17][good]
    c = _centre(kp, sc)
    if c is None:
        return None
    hgt = float(pts[:, 1].max() - pts[:, 1].min())
    wid = float(pts[:, 0].max() - pts[:, 0].min())
    return c, max(hgt, wid * 1.2, 1.0), good


def _same_body(a, b, ka, kb) -> float:
    """How far apart two skeletons are, in units of their size (0 = on top of each other)."""
    (ca, sa, ga), (cb, sb, gb) = a, b
    s = (sa + sb) / 2
    both = ga & gb
    if both.sum() >= 4:
        d = np.linalg.norm(np.asarray(ka, float)[:17][both] - np.asarray(kb, float)[:17][both], axis=1)
        return float(np.median(d)) / s
    return float(np.hypot(ca[0] - cb[0], ca[1] - cb[1])) / s


def dedupe(per_frame: list) -> list[list[int]]:
    """The pose model sometimes puts two skeletons on one person: keep the surer one."""
    keep = []
    for ps in per_frame:
        info = [_body(kp, sc) for kp, sc in ps]
        order = sorted((i for i, x in enumerate(info) if x is not None), key=lambda i: -float(np.asarray(ps[i][1])[:17].sum()))
        kept: list[int] = []
        for i in order:
            if all(_same_body(info[i], info[j], ps[i][0], ps[j][0]) > 0.08 for j in kept):
                kept.append(i)
        keep.append(sorted(kept))
    return keep


@dataclass
class Piece:
    members: dict = field(default_factory=dict)   # frame → person index
    centres: dict = field(default_factory=dict)   # frame → (x, y)
    sizes: dict = field(default_factory=dict)     # frame → body size (px)

    @property
    def first(self) -> int: return min(self.members)

    @property
    def last(self) -> int: return max(self.members)

    def size(self, at: int | None = None) -> float:
        if at is None:
            return float(np.median(list(self.sizes.values())))
        near = [self.sizes[g] for g in range(at - 6, at + 7) if g in self.sizes] or list(self.sizes.values())
        return float(np.median(near))

    def velocity(self, at: int, step: int):
        """Recent speed at an end of the track (px per frame), from up to the last ~10 frames there."""
        fs = [g for g in range(at - 10 * step, at + step, step) if g in self.centres] if step > 0 else \
             [g for g in range(at, at - 11 * step) if g in self.centres]
        if len(fs) < 2:
            return 0.0, 0.0
        a, b = min(fs), max(fs)
        span = (b - a) or 1
        return (self.centres[b][0] - self.centres[a][0]) / span, (self.centres[b][1] - self.centres[a][1]) / span

    def add(self, other: 'Piece', only_missing: bool = False):
        for f, m in other.members.items():
            if only_missing and f in self.members:
                continue
            self.members[f] = m
            self.centres[f] = other.centres[f]
            self.sizes[f] = other.sizes[f]


def _link(per_frame: list, keep: list[list[int]], w: float, fps: float) -> list[Piece]:
    """Frame to frame: each person goes to the track that was heading to where they are, scaled to their size."""
    from scipy.optimize import linear_sum_assignment

    max_gap = max(1, int(round(fps * 0.5)))
    pieces: list[Piece] = []
    for f, ps in enumerate(per_frame):
        dets = [(i, _body(*ps[i])) for i in keep[f]]
        dets = [(i, b) for i, b in dets if b is not None]
        live = [p for p in pieces if f - p.last <= max_gap]
        used_d: set[int] = set()
        if dets and live:
            big = 1e6
            cost = np.full((len(dets), len(live)), big)
            for a, (_i, (c, s, _g)) in enumerate(dets):
                for t, p in enumerate(live):
                    gap = f - p.last
                    vx, vy = p.velocity(p.last, 1)
                    lc = p.centres[p.last]
                    ex, ey = lc[0] + vx * gap, lc[1] + vy * gap
                    ps_ = p.size(p.last)
                    scale = max((s + ps_) / 2, w * 0.03)
                    d = float(np.hypot(c[0] - ex, c[1] - ey)) / scale
                    ratio = max(s, ps_) / max(1.0, min(s, ps_))
                    if d <= 0.45 + 0.08 * gap and ratio <= 1.8:
                        cost[a, t] = d + 0.3 * np.log(ratio) + 0.02 * gap
            rows, cols = linear_sum_assignment(cost)
            for a, t in zip(rows, cols):
                if cost[a, t] >= big:
                    continue
                i, (c, s, _g) = dets[a]
                live[t].members[f] = i
                live[t].centres[f] = c
                live[t].sizes[f] = s
                used_d.add(a)
        for a, (i, (c, s, _g)) in enumerate(dets):
            if a not in used_d:
                p = Piece()
                p.members[f], p.centres[f], p.sizes[f] = i, c, s
                pieces.append(p)
    return pieces


def _merge_twins(pieces: list[Piece]) -> list[Piece]:
    """Two tracks that sit on one body at the same time are one person (missed duplicates)."""
    pieces = sorted(pieces, key=lambda p: -len(p.members))
    out: list[Piece] = []
    for p in pieces:
        for q in out:
            both = [f for f in p.members if f in q.members]
            if len(both) < 3:
                continue
            d = np.median([np.hypot(p.centres[f][0] - q.centres[f][0], p.centres[f][1] - q.centres[f][1]) / ((p.sizes[f] + q.sizes[f]) / 2) for f in both])
            if d < 0.12:
                q.add(p, only_missing=True)
                break
        else:
            out.append(p)
    return out


def _stitch(pieces: list[Piece], w: float, fps: float) -> list[Piece]:
    """Join one person's pieces through occlusions and fast moves: the next piece starts where they were heading, at their size."""
    pieces = sorted(pieces, key=lambda p: -len(p.members))
    taken: set[int] = set()
    people: list[Piece] = []
    for i, base in enumerate(pieces):
        if i in taken:
            continue
        taken.add(i)
        cur = Piece(dict(base.members), dict(base.centres), dict(base.sizes))
        for step in (1, -1):
            for _ in range(60):
                edge = cur.last if step > 0 else cur.first
                vx, vy = cur.velocity(edge, step)
                ex, ey = cur.centres[edge]
                es = cur.size(edge)
                best, bd = -1, None
                for j, p in enumerate(pieces):
                    if j in taken:
                        continue
                    start = p.first if step > 0 else p.last
                    gap = (start - edge) * step
                    if gap < 1 or gap > fps * 2.0:
                        continue
                    if any(f in cur.members for f in p.members):
                        continue
                    sx, sy = p.centres[start]
                    ss = p.size(start)
                    ratio = max(es, ss) / max(1.0, min(es, ss))
                    if ratio > 1.6:
                        continue
                    scale = max((es + ss) / 2, w * 0.03)
                    t = min(gap, fps * 0.7)                       # don't extrapolate a run for ever
                    moved = np.hypot(sx - (ex + vx * t * step), sy - (ey + vy * t * step)) / scale
                    still = np.hypot(sx - ex, sy - ey) / scale
                    d = float(min(moved, still))
                    if d <= 0.6 + 0.6 * gap / fps and (bd is None or d < bd):
                        best, bd = j, d
                if best < 0:
                    break
                taken.add(best)
                cur.add(pieces[best])
        people.append(cur)
    return people


def track_everyone(per_frame: list, w: float, fps: float) -> list[Piece]:
    """per_frame[f] = [(kp (N,2), sc (N,)), …]. Returns one Piece per person, biggest first."""
    n = len(per_frame)
    keep = dedupe(per_frame)
    pieces = _link(per_frame, keep, w, fps)
    pieces = _merge_twins(pieces)
    people = _stitch(pieces, w, fps)
    people = _merge_twins(people)
    keep_n = max(8, int(n * 0.10))
    people = [p for p in people if len(p.members) >= keep_n]
    return sorted(people, key=lambda p: -len(p.members))


def build_people(per_frame: list, w: float, h: float, fps: float, model: str, max_fps: float = 30.0) -> list[dict]:
    """Numbered people (left → right), each with a Studio-ready track."""
    pieces = track_everyone(per_frame, w, fps)
    step = max(1, int(round(fps / max_fps))) if fps > max_fps * 1.2 else 1
    out_fps = fps / step
    idx = list(range(0, len(per_frame), step))
    rows = []
    # Numbers are locked where each person stands still at the start (their first ~half second in view),
    # left to right; anyone who walks in later is numbered after, in the order they appear.
    # The number then stays with that person however they move.
    def start_of(q: Piece):
        fs = sorted(q.members)
        first = fs[0]
        early = [f for f in fs if f - first <= max(3, int(fps * 0.5))]
        at_start = first <= max(3, int(fps * 0.5))
        return (0 if at_start else 1, 0 if at_start else first, float(np.median([q.centres[f][0] for f in early])))
    for p in sorted(pieces, key=start_of):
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
