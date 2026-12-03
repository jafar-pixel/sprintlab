"""Ground contacts from a gate camera's clip.

Each PROVEN gate camera sits on its yard line and sees about 5 yd either
side, so together the gates see the whole 40. Every gate records a short
clip around the rep; this finds the athlete's ground contacts in it (time
of touchdown and toe-off on the clip's own timeline). The app puts all the
gates' contacts on the gate clock, merges the overlaps, and counts steps
and step frequency for every split.

Pose: RTMLib BodyWithFeet (Halpe26: ankles, heels and toes) in lightweight
mode, and the same athlete selection as the main analysis.
"""

from __future__ import annotations

import numpy as np

# Halpe26 indices
L_ANKLE, R_ANKLE = 15, 16
L_TOE, R_TOE = 20, 21
L_HEEL, R_HEEL = 24, 25
MIN_SCORE = 0.3

_model = None


def _body():
    global _model
    if _model is None:
        from rtmlib import BodyWithFeet
        _model = BodyWithFeet(mode="lightweight", backend="onnxruntime", device="cpu")
    return _model


def contacts_from_track(kp: np.ndarray, sc: np.ndarray, times: np.ndarray) -> list[dict]:
    """kp (n, 26, 2) px, sc (n, 26), times (n,) seconds. Same rule as the
    app's step detector: a foot is down when its lowest point is within 12%
    of its local up-down range from the local ground (±0.35 s)."""
    n = len(times)
    if n < 4:
        return []
    dt = float(np.median(np.diff(times))) if n > 1 else 1 / 30
    fps = 1.0 / dt if dt > 0 else 30.0
    half = max(2, round(fps * 0.35))
    min_frames = max(1, round(fps * 0.03))
    gap_fill = max(1, round(fps * 0.02))
    out = []
    for foot, idx in (("left", (L_HEEL, L_TOE, L_ANKLE)), ("right", (R_HEEL, R_TOE, R_ANKLE))):
        y = np.full(n, np.nan)
        for f in range(n):
            ok = [i for i in idx if sc[f, i] >= MIN_SCORE]
            if ok:
                y[f] = max(kp[f, i, 1] for i in ok)
        g = np.zeros(n, bool)
        for i in range(n):
            if np.isnan(y[i]):
                continue
            w = y[max(0, i - half): i + half + 1]
            w = w[~np.isnan(w)]
            lo, hi = w.max(), w.min()
            rng = lo - hi
            g[i] = rng > 0 and y[i] >= lo - rng * 0.12
        i = 1
        while i < n - 1:
            if not g[i]:
                k = i
                while k < n and not g[k] and k - i < gap_fill:
                    k += 1
                if k < n and g[k] and g[i - 1]:
                    g[i:k] = True
                i = k if k > i else i + 1
            else:
                i += 1
        s = -1
        for i in range(n + 1):
            on = i < n and g[i]
            if on and s < 0:
                s = i
            if not on and s >= 0:
                if i - s >= min_frames and s > 0 and i < n:
                    out.append({"foot": foot, "on": float(times[s]), "off": float(times[i - 1] + dt)})
                s = -1
    out.sort(key=lambda c: c["on"])
    return out


def analyze_clip(path: str, max_fps: float = 120.0) -> dict:
    import cv2

    from proven_track import pick_athlete

    cap = cv2.VideoCapture(path)
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)) or 640
    skip = max(1, int(round(src_fps / max_fps))) if src_fps < 1000 else 1
    body = _body()
    persons, times = [], []
    i = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000.0
        if i % skip == 0:
            kps, scs = body(frame)
            persons.append([(np.asarray(k), np.asarray(s)) for k, s in zip(kps, scs)])
            times.append(t)
        i += 1
    cap.release()
    if not times:
        return {"contacts": [], "frames": 0}
    t = np.asarray(times)
    span = t[-1] - t[0]
    fps = (len(t) - 1) / span if span > 0 else 30.0
    choice = pick_athlete(persons, width, fps)
    kp = np.zeros((len(t), 26, 2))
    sc = np.zeros((len(t), 26))
    for f, (ps, ci) in enumerate(zip(persons, choice)):
        if ci is not None:
            kp[f], sc[f] = ps[ci][0][:26], ps[ci][1][:26]
    return {"contacts": contacts_from_track(kp, sc, t), "frames": len(t), "fps": round(fps, 1)}
