"""PROVEN: follow the athlete, not bystanders.

The pose model returns every person it sees in a frame. SprintLab kept only
the first one, so a coach or teammate standing in view could be measured
instead of the athlete. Here every detection is linked frame to frame into
tracks (nearest hip centre), and the track that travels furthest across the
frame — the athlete running the lane — is kept.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

MIN_SCORE = 0.3
L_HIP, R_HIP = 11, 12


def centre(kp2: np.ndarray, sc: np.ndarray) -> tuple[float, float] | None:
    """Hip midpoint, or the mean of confident points if hips are missing."""
    if sc[L_HIP] >= MIN_SCORE and sc[R_HIP] >= MIN_SCORE:
        return float((kp2[L_HIP, 0] + kp2[R_HIP, 0]) / 2), float((kp2[L_HIP, 1] + kp2[R_HIP, 1]) / 2)
    good = sc[:23] >= MIN_SCORE
    if good.sum() < 4:
        return None
    pts = kp2[:23][good]
    return float(pts[:, 0].mean()), float(pts[:, 1].mean())


@dataclass
class Track:
    members: dict[int, int] = field(default_factory=dict)  # frame → person index
    centres: dict[int, tuple[float, float]] = field(default_factory=dict)
    last_frame: int = -1
    vx: float = 0.0
    vy: float = 0.0

    def last_centre(self):
        return self.centres[self.last_frame]

    def predict(self, f: int):
        x, y = self.last_centre()
        g = f - self.last_frame
        return x + self.vx * g, y + self.vy * g

    def add(self, f: int, pi: int, c):
        if self.last_frame >= 0:
            g = f - self.last_frame
            lx, ly = self.last_centre()
            nvx, nvy = (c[0] - lx) / g, (c[1] - ly) / g
            self.vx = nvx if len(self.members) == 1 else 0.6 * nvx + 0.4 * self.vx
            self.vy = nvy if len(self.members) == 1 else 0.6 * nvy + 0.4 * self.vy
        self.members[f] = pi
        self.centres[f] = c
        self.last_frame = f

    def travel(self) -> float:
        if len(self.centres) < 2:
            return 0.0
        fs = sorted(self.centres)
        run = abs(self.centres[fs[-1]][0] - self.centres[fs[0]][0])
        ys = [c[1] for c in self.centres.values()]
        jump = max(ys) - min(ys)  # a jumper travels up and down, not along
        return max(run, jump)


def _dedupe(cents: list, persons: list, near: float) -> list:
    """The detector sometimes finds one person twice; keep the more confident copy."""
    keep = list(cents)
    for i in range(len(cents)):
        for j in range(i + 1, len(cents)):
            a, b = keep[i], keep[j]
            if a is None or b is None:
                continue
            if ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5 >= near:
                continue
            ki, kj = persons[i][0][:23], persons[j][0][:23]
            ok = (persons[i][1][:23] >= MIN_SCORE) & (persons[j][1][:23] >= MIN_SCORE)
            if ok.sum() >= 6 and float(np.mean(np.linalg.norm(ki[ok] - kj[ok], axis=1))) < near:
                si = float(np.mean(persons[i][1][:23]))
                sj = float(np.mean(persons[j][1][:23]))
                if si >= sj:
                    keep[j] = None
                else:
                    keep[i] = None
    return keep


def _dist(a, b) -> float:
    return ((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2) ** 0.5


def pick_athlete(per_frame: list[list[tuple[np.ndarray, np.ndarray]]], frame_w: float, fps: float) -> list[int | None]:
    """per_frame[f] = [(kp2 (N,2), scores (N,)) for each person].
    Returns, for every frame, the index of the athlete's detection (or None).

    1. Set aside people standing still: a detection is static when someone
       sits on the same spot a few frames before and after.
    2. Link the moving detections into tracks (nearest to each track's
       predicted spot) and take the one that covers the most ground.
       Bystanders are out of the way, so the runner cannot be swapped onto
       one when they cross.
    3. Fill frames inside the run from the path, then follow the athlete
       back into their stance before the start and on after they stop.
    """
    n = len(per_frame)
    max_gap = max(1, int(round(fps * 0.5)))
    k = max(2, int(round(fps * 0.15)))  # look 0.15 s each way to call someone static
    still = frame_w * 0.008  # same spot
    jump = frame_w * 0.05  # max miss from the predicted spot, per frame of gap
    near = frame_w * 0.01  # duplicate detections of one person
    cents = [_dedupe([centre(kp, sc) for kp, sc in ps], ps, near) for ps in per_frame]

    def occupied(f: int, c) -> bool:
        return any(o is not None and _dist(o, c) <= still for o in cents[f])

    moving: list[list[bool]] = []
    for f in range(n):
        row = []
        for c in cents[f]:
            if c is None:
                row.append(False)
                continue
            sides = [occupied(g, c) for g in (f - k, f + k) if 0 <= g < n]
            row.append(not (sides and all(sides)))
        moving.append(row)

    tracks: list[Track] = []
    for f in range(n):
        live = [t for t in tracks if f - t.last_frame <= max_gap]
        pairs = []
        for pi, c in enumerate(cents[f]):
            if not moving[f][pi]:
                continue
            for ti, t in enumerate(live):
                d = _dist(c, t.predict(f))
                if d <= jump * (f - t.last_frame):
                    pairs.append((d, pi, ti))
        pairs.sort()
        used_p, used_t = set(), set()
        for d, pi, ti in pairs:
            if pi in used_p or ti in used_t:
                continue
            live[ti].add(f, pi, cents[f][pi])
            used_p.add(pi)
            used_t.add(ti)
        for pi, c in enumerate(cents[f]):
            if moving[f][pi] and pi not in used_p:
                t = Track()
                t.add(f, pi, c)
                tracks.append(t)

    out: list[int | None] = [None] * n
    tracks = [t for t in tracks if len(t.members) >= 3]
    if not tracks:
        return out
    athlete = max(tracks, key=lambda t: (t.travel(), len(t.members)))

    # Keep only the part of the track where it is actually running: a track
    # may have started on a bystander the runner passed.
    fs = sorted(athlete.centres)
    def moving_at(i: int) -> bool:
        j = min(len(fs) - 1, i + k)
        return _dist(athlete.centres[fs[j]], athlete.centres[fs[i]]) > still * (fs[j] - fs[i] or 1)
    lo = next((i for i in range(len(fs)) if moving_at(i)), 0)
    hi = next((i for i in range(len(fs) - 1, -1, -1) if moving_at(max(0, i - k))), len(fs) - 1)
    fs = fs[lo:hi + 1]
    xs = np.array([athlete.centres[f][0] for f in fs])
    ys = np.array([athlete.centres[f][1] for f in fs])
    tol = frame_w * 0.04
    for f in range(fs[0], fs[-1] + 1):
        if f in fs:
            out[f] = athlete.members[f]
            continue
        p = (float(np.interp(f, fs, xs)), float(np.interp(f, fs, ys)))
        best = min(((_dist(c, p), i) for i, c in enumerate(cents[f]) if c is not None), default=None)
        if best is not None and best[0] <= tol:
            out[f] = best[1]

    # Walk outwards from the run, predicting with the athlete's speed, back
    # into the stance before the start and on after the finish. Any detection
    # (standing or moving) can be taken, the nearest to the prediction.
    walk_tol = frame_w * 0.03
    for step, edge in ((-1, fs[0]), (1, fs[-1])):
        inner = fs[min(len(fs) - 1, k)] if step < 0 else fs[max(0, len(fs) - 1 - k)]
        last = cents[edge][out[edge]]
        span = (edge - inner) or 1
        vx = (last[0] - cents[inner][out[inner]][0]) / span if out[inner] is not None else 0.0
        vy = (last[1] - cents[inner][out[inner]][1]) / span if out[inner] is not None else 0.0
        misses, f = 0, edge + step
        while 0 <= f < n and misses <= max_gap:
            g = misses + 1
            pred = (last[0] + vx * step * g, last[1] + vy * step * g)
            best = min(((_dist(c, pred), i) for i, c in enumerate(cents[f]) if c is not None), default=None)
            if best is not None and best[0] <= walk_tol * g:
                c = cents[f][best[1]]
                nvx, nvy = (c[0] - last[0]) / (step * g), (c[1] - last[1]) / (step * g)
                vx, vy = 0.5 * vx + 0.5 * nvx, 0.5 * vy + 0.5 * nvy
                out[f], last, misses = best[1], c, 0
            else:
                misses += 1
            f += step
    return out
