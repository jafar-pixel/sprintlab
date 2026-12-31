"""PROVEN · lock on to the athletes the coach picked.

The coach pauses a clip, taps an athlete and names them (or makes a new
athlete). The worker then follows only that athlete through the whole clip,
forward and back from the tap: where they were heading, their size, and the
colours of their top and shorts, so the track does not jump to the athlete
beside them. If they are fully hidden the track has a gap rather than a guess.
More taps on the same athlete (on later frames) re-anchor the lock.

Also measures whether the camera pans, so step lengths are not drawn on a
moving picture.
"""
from __future__ import annotations

import numpy as np

from proven_people import MIN_SCORE, _body, dedupe, to_mp33

L_SH, R_SH, L_HIP, R_HIP, L_KNEE, R_KNEE = 5, 6, 11, 12, 13, 14


# ── what someone is wearing ───────────────────────────────────────────────
def _hist(hsv, x0, y0, x1, y1):
    import cv2
    h, w = hsv.shape[:2]
    x0, x1 = max(0, int(min(x0, x1))), min(w, int(max(x0, x1)))
    y0, y1 = max(0, int(min(y0, y1))), min(h, int(max(y0, y1)))
    if x1 - x0 < 3 or y1 - y0 < 3:
        return None
    roi = hsv[y0:y1, x0:x1]
    hist = cv2.calcHist([roi], [0, 1, 2], None, [8, 4, 3], [0, 180, 0, 256, 0, 256]).flatten()
    s = hist.sum()
    return hist / s if s > 0 else None


def look_of(hsv, kp: np.ndarray, sc: np.ndarray):
    """Colours of the top (shoulders→hips) and of the shorts/thighs (hips→knees). None = not enough of them seen."""
    ok = lambda *i: all(sc[j] >= MIN_SCORE for j in i)  # noqa: E731
    parts = []
    if ok(L_SH, R_SH, L_HIP, R_HIP):
        xs = [kp[j][0] for j in (L_SH, R_SH, L_HIP, R_HIP)]
        ys = [kp[j][1] for j in (L_SH, R_SH, L_HIP, R_HIP)]
        pad = (max(xs) - min(xs)) * 0.1
        parts.append(_hist(hsv, min(xs) + pad, min(ys), max(xs) - pad, max(ys)))
    else:
        parts.append(None)
    if ok(L_HIP, R_HIP, L_KNEE, R_KNEE):
        xs = [kp[j][0] for j in (L_HIP, R_HIP, L_KNEE, R_KNEE)]
        top = (kp[L_HIP][1] + kp[R_HIP][1]) / 2
        bot = (kp[L_KNEE][1] + kp[R_KNEE][1]) / 2
        parts.append(_hist(hsv, min(xs), top, max(xs), top + (bot - top) * 0.6))
    else:
        parts.append(None)
    return parts if any(p is not None for p in parts) else None


def look_gap(a, b) -> float | None:
    """0 = same clothes, 1 = nothing alike (Bhattacharyya distance, averaged over the parts both show)."""
    if a is None or b is None:
        return None
    ds = []
    for pa, pb in zip(a, b):
        if pa is None or pb is None:
            continue
        bc = float(np.sum(np.sqrt(pa * pb)))
        ds.append(float(np.sqrt(max(0.0, 1.0 - bc))))
    return float(np.mean(ds)) if ds else None


def blend(a, b, keep=0.9):
    if a is None:
        return b
    if b is None:
        return a
    return [pb if pa is None else pa if pb is None else keep * pa + (1 - keep) * pb for pa, pb in zip(a, b)]


# ── reading the clip ──────────────────────────────────────────────────────
def scan_video(tracker, path: str):
    """Everyone the pose model sees each frame, with what they're wearing, and how the camera moves.
    → (per_frame [[(kp, sc), …]], looks [[look, …]], shifts [(dx, dy) px], fps, w, h)"""
    import cv2
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    per_frame, looks, shifts = [], [], []
    prev = None
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        _k3, scores, _simcc, k2 = tracker(frame)
        ps = [(np.asarray(k2[i]), np.asarray(scores[i])) for i in range(min(len(k2), len(scores)))]
        hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
        per_frame.append(ps)
        looks.append([look_of(hsv, kp, sc) for kp, sc in ps])
        small = cv2.resize(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY), (160, max(1, int(160 * h / max(1, w))))).astype(np.float32)
        if prev is None:
            shifts.append((0.0, 0.0))
        else:
            (dx, dy), _r = cv2.phaseCorrelate(prev, small)
            shifts.append((float(dx) * w / 160, float(dy) * w / 160))
        prev = small
    cap.release()
    return per_frame, looks, shifts, float(fps), w, h


def camera_moves(shifts, w: float) -> bool:
    """Does the camera pan or follow (not just a hand shake)?"""
    if len(shifts) < 10:
        return False
    mags = np.array([np.hypot(dx, dy) for dx, dy in shifts[1:]])
    moving = mags > w * 0.004
    return bool(moving.mean() > 0.25)


# ── following one athlete ─────────────────────────────────────────────────
def _seed_det(ps, keep, x, y):
    """The skeleton under the coach's tap."""
    best, bd = None, None
    for i in keep:
        b = _body(*ps[i])
        if b is None:
            continue
        kp, sc = np.asarray(ps[i][0]), np.asarray(ps[i][1])
        good = sc[:17] >= MIN_SCORE
        pts = kp[:17][good]
        x0, y0 = pts.min(0)
        x1, y1 = pts.max(0)
        pad = b[1] * 0.15
        inside = x0 - pad <= x <= x1 + pad and y0 - pad <= y <= y1 + pad
        d = np.hypot(b[0][0] - x, b[0][1] - y) / b[1] + (0 if inside else 1.0)
        if d <= 1.6 and (bd is None or d < bd):
            best, bd = i, d
    return best


def follow(per_frame, keep, looks, f0: int, i0: int, fps: float, w: float, claimed: list[set], step: int) -> dict:
    """From the seed (frame f0, skeleton i0) one way through the clip. → {frame: skeleton index}"""
    out = {f0: i0}
    c, s, _g = _body(*per_frame[f0][i0])
    v = (0.0, 0.0)
    seed_look = looks[f0][i0]
    look = seed_look
    last = f0
    max_lost = int(fps * 3.0)
    f = f0 + step
    while 0 <= f < len(per_frame) and abs(f - last) <= max_lost:
        gap = abs(f - last)
        t = min(gap, fps * 0.7)
        px, py = c[0] + v[0] * t, c[1] + v[1] * t
        best, bc = None, None
        for i in keep[f]:
            if i in claimed[f]:
                continue
            b = _body(*per_frame[f][i])
            if b is None:
                continue
            (cx, cy), ss, _ = b
            scale = max((s + ss) / 2, w * 0.03)
            d = min(np.hypot(cx - px, cy - py), np.hypot(cx - c[0], cy - c[1])) / scale
            ratio = max(s, ss) / max(1.0, min(s, ss))
            lg = look_gap(look, looks[f][i])
            lg0 = look_gap(seed_look, looks[f][i])
            lgs = [x for x in (lg, lg0) if x is not None]
            lgm = min(lgs) if lgs else None
            reach = 0.55 + 0.12 * gap if gap <= fps * 0.5 else 0.55 + 0.12 * fps * 0.5 + 0.5 * (gap / fps)
            if d > reach or ratio > 1.8:
                continue
            if lgm is not None and lgm > (0.5 if gap <= 3 else 0.38):   # after a gap, the clothes must match well
                continue
            if lgm is None and gap > 3:
                continue
            cost = d + 0.4 * np.log(ratio) + 1.6 * (lgm if lgm is not None else 0.35)
            if bc is None or cost < bc:
                best, bc = i, cost
        if best is not None:
            (cx, cy), ss, _ = _body(*per_frame[f][best])
            nv = ((cx - c[0]) / gap, (cy - c[1]) / gap)          # per frame, in the direction we are going
            v = (0.6 * v[0] + 0.4 * nv[0], 0.6 * v[1] + 0.4 * nv[1]) if out else nv
            c, s = (cx, cy), 0.8 * s + 0.2 * ss
            look = blend(look, looks[f][best])
            out[f] = best
            last = f
        f += step
    return out


def lock_tracks(per_frame, looks, locks: list[dict], fps: float, w: float, h: float) -> list[dict]:
    """locks: [{'no', 'seeds': [{'t', 'x', 'y'} (0–1)]}] → [{'no', 'members': {frame: index}, 'found': bool}]"""
    keep = dedupe(per_frame)
    claimed: list[set] = [set() for _ in per_frame]
    out = []
    for lk in locks:
        runs = []
        for sd in lk.get('seeds') or []:
            f0 = int(round(float(sd['t']) * fps))
            f0 = max(0, min(len(per_frame) - 1, f0))
            i0 = None
            for df in (0, 1, -1, 2, -2, 3, -3):
                g = f0 + df
                if 0 <= g < len(per_frame):
                    i0 = _seed_det(per_frame[g], keep[g], float(sd['x']) * w, float(sd['y']) * h)
                    if i0 is not None:
                        f0 = g
                        break
            if i0 is None:
                continue
            fw = follow(per_frame, keep, looks, f0, i0, fps, w, claimed, 1)
            bw = follow(per_frame, keep, looks, f0, i0, fps, w, claimed, -1)
            runs.append((f0, {**bw, **fw}))
        members: dict[int, int] = {}
        for f in range(len(per_frame)):
            # where two taps disagree, trust the one nearest in time
            for f0, m in sorted(runs, key=lambda r: abs(r[0] - f)):
                if f in m:
                    members[f] = m[f]
                    break
        for f, i in members.items():
            claimed[f].add(i)
        out.append({'no': lk['no'], 'members': members, 'found': bool(runs)})
    return out


# ── read the pose again where the athlete was missed ─────────────────────
def box_pose(tracker, image, box):
    """Pose for one box only (the pose model crops and enlarges the box itself). → (kp, sc) or None"""
    pm = getattr(tracker, 'pose_model', None)
    if pm is None or image is None:
        return None
    try:
        out = pm(image, bboxes=[list(map(float, box))])
    except Exception:  # noqa: BLE001
        return None
    if type(pm).__name__ == 'RTMPose3d':
        _k3, scores, _simcc, k2 = out
    else:
        k2, scores = out
    if not len(k2):
        return None
    return np.asarray(k2[0]), np.asarray(scores[0])


def _box(c, s, w, h):
    """A box around a person centred on their hips, s = their height in px."""
    half_w, up, down = 0.6 * s, 0.85 * s, 0.75 * s
    return (max(0.0, c[0] - half_w), max(0.0, c[1] - up), min(w, c[0] + half_w), min(h, c[1] + down))


def refine_members(members: dict, per_frame, looks, pose_at, fps: float, w: float, h: float) -> int:
    """Fill the frames where the locked athlete was missed (too small, far away, or not detected that frame)
    by reading the pose inside the box where they must be: between two seen frames, or running on from the
    first and last seen frames. pose_at(frame, box) → (kp, sc) or None. A frame is only kept when the pose
    found is the same size, in the right place. Changes members/per_frame/looks in place → frames added."""
    seen = sorted(members)
    if len(seen) < 2:
        return 0
    body = lambda f: _body(*per_frame[f][members[f]])  # noqa: E731
    added = 0

    def accept(f, c_pred, s_pred, got):
        nonlocal added
        if got is None:
            return None
        b = _body(*got)
        if b is None:
            return None
        (cx, cy), ss, good = b
        if good.sum() < 8 or np.hypot(cx - c_pred[0], cy - c_pred[1]) > 0.6 * s_pred or max(ss, s_pred) / max(1.0, min(ss, s_pred)) > 1.6:
            return None
        per_frame[f].append(got)
        looks[f].append(None)
        members[f] = len(per_frame[f]) - 1
        added += 1
        return (cx, cy), ss

    # between two seen frames (up to 3 s apart): where they must be is in between
    for a, b in zip(seen, seen[1:]):
        if b - a < 2 or b - a > fps * 3:
            continue
        ba, bb = body(a), body(b)
        if ba is None or bb is None:
            continue
        for f in range(a + 1, b):
            r = (f - a) / (b - a)
            c = (ba[0][0] + r * (bb[0][0] - ba[0][0]), ba[0][1] + r * (bb[0][1] - ba[0][1]))
            sz = ba[1] + r * (bb[1] - ba[1])
            accept(f, c, sz, pose_at(f, _box(c, sz, w, h)))

    # before the first and after the last seen frame: run on with their speed, size shrinking or growing as it was
    def run_on(edge: list[int], step: int):
        pts = [body(f) for f in edge]
        pts = [(f, p) for f, p in zip(edge, pts) if p is not None]
        if len(pts) < 2:
            return
        (f1, p1), (f2, p2) = pts[0], pts[-1]
        n = max(1, abs(f2 - f1))
        v = ((p1[0][0] - p2[0][0]) / n, (p1[0][1] - p2[0][1]) / n)   # per frame, going further out
        k = (p1[1] / max(1.0, p2[1])) ** (1 / n)                        # size change per frame
        c, sz, last = p1[0], p1[1], f1
        f = f1 + step
        while 0 <= f < len(per_frame) and abs(f - last) <= fps * 0.5 and sz > 12:
            if f in members:
                break
            g = abs(f - last)
            cp, sp = (c[0] + v[0] * g, c[1] + v[1] * g), sz * k ** g
            hit = accept(f, cp, sp, pose_at(f, _box(cp, sp, w, h)))
            if hit:
                (nc, ns) = hit
                v = (0.7 * v[0] + 0.3 * (nc[0] - c[0]) / g, 0.7 * v[1] + 0.3 * (nc[1] - c[1]) / g)
                c, sz, last = nc, ns, f
            f += step

    run_on(seen[:6], -1)
    run_on(seen[-6:][::-1], 1)
    return added


def lock_rows(per_frame, looks, shifts, locks, fps, w, h, model: str, max_fps: float = 30.0, pose_at=None) -> list[dict]:
    """Studio-ready tracks for the locked athletes. pose_at(frame, box) fills frames where they were missed."""
    res = lock_tracks(per_frame, looks, locks, fps, w, h)
    if pose_at is not None:
        for r in res:
            if r['found']:
                refine_members(r['members'], per_frame, looks, pose_at, fps, w, h)
    step = max(1, int(round(fps / max_fps))) if fps > max_fps * 1.2 else 1
    idx = list(range(0, len(per_frame), step))
    moving = camera_moves(shifts, w)
    rows = []
    for r, lk in zip(res, locks):
        frames = []
        for f in idx:
            i = r['members'].get(f)
            frames.append({'t': round(f / fps, 3), 'k': None if i is None else to_mp33(np.asarray(per_frame[f][i][0]), np.asarray(per_frame[f][i][1]), w, h)})
        got = [fr for fr in frames if fr['k']]
        rows.append({
            'no': r['no'], 'found': r['found'],
            'coverage': round(len(got) / max(1, len(frames)), 3),
            'first_t': got[0]['t'] if got else 0, 'last_t': got[-1]['t'] if got else 0,
            'track': {'fps': round(fps / step, 3), 'w': int(w), 'h': int(h), 'model': model, 'frames': frames,
                      'seeds': lk.get('seeds') or [], 'camera': {'moving': moving}},
        })
    return rows
