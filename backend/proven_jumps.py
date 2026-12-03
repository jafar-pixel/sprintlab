"""PROVEN jump engine.

Runs Kinemotion's validated jump algorithms (vendored in kinemotion_lite,
MIT) on the keypoints PROVEN already tracked with RTMLib, so there is one
pose engine for the whole battery.

Everything timed comes from flight and contact times, which need no
distance scale:  jump height = g * t_flight^2 / 8,  RSI = height / contact.
Broad-jump distance needs a scale, so it is returned in pixels with the
athlete's leg+trunk length in pixels; the app turns that into metres with
the athlete's height (same body-scale method as the sprint tests).
"""

from __future__ import annotations

import numpy as np
from scipy.signal import savgol_filter

from kinemotion_lite.core.auto_tuning import (
    QualityPreset,
    VideoCharacteristics,
    analyze_tracking_quality,
    auto_tune_parameters,
)
from kinemotion_lite.countermovement_jump.analysis import compute_signed_velocity, detect_cmj_phases
from kinemotion_lite.countermovement_jump.kinematics import calculate_cmj_metrics
from kinemotion_lite.drop_jump.analysis import ContactState, detect_ground_contact, find_contact_phases
from kinemotion_lite.drop_jump.kinematics import calculate_drop_jump_metrics

G = 9.81
MIN_SCORE = 0.3
# COCO-WholeBody: 11/12 hips, 13/14 knees, 15/16 ankles,
# 17/20 big toes, 19/22 heels, 5/6 shoulders
FOOT = (15, 16, 17, 20, 19, 22)
TOES = (17, 20)
HEELS = (19, 22)
HIPS = (11, 12)


def _kp(frames_data, n_kpts):
    """(n, k, 3) array of x, y, score from the flat rows server.py builds."""
    a = np.array([row[: n_kpts * 3] for row in frames_data], dtype=float)
    return a.reshape(len(frames_data), n_kpts, 3)


def _mean_y(kp, idx):
    sel = kp[:, idx, :]
    ok = sel[:, :, 2] >= MIN_SCORE
    ys = np.where(ok, sel[:, :, 1], np.nan)
    vis = np.where(ok, sel[:, :, 2], 0.0).mean(axis=1)
    with np.errstate(all="ignore"):
        return np.nanmean(ys, axis=1), vis


def _fill(y):
    y = y.copy()
    good = ~np.isnan(y)
    if good.sum() < 2:
        return None
    idx = np.arange(len(y))
    y[~good] = np.interp(idx[~good], idx[good], y[good])
    return y


def _smooth(y, window):
    if len(y) < window + 2:
        return y
    return savgol_filter(y, window, 2)


def _h(t):
    return G * t * t / 8.0


def body_px(kp) -> float | None:
    """Leg + trunk length in pixels (p90 over the clip, side-on camera)."""
    def seg(a, b):
        ok = (kp[:, a, 2] >= 0.5) & (kp[:, b, 2] >= 0.5)
        return np.hypot(*(kp[ok, a, :2] - kp[ok, b, :2]).T)
    shank = np.concatenate([seg(13, 15), seg(14, 16)])
    thigh = np.concatenate([seg(11, 13), seg(12, 14)])
    ok = (kp[:, [5, 6, 11, 12], 2] >= 0.5).all(axis=1)
    sh = kp[ok][:, [5, 6], :2].mean(axis=1)
    hp = kp[ok][:, [11, 12], :2].mean(axis=1)
    trunk = np.hypot(*(sh - hp).T)
    if min(len(shank), len(thigh), len(trunk)) < 5:
        return None
    return float(sum(np.percentile(s, 90) for s in (shank, thigh, trunk)))


def _phases(states):
    return [(s, e, st) for s, e, st in find_contact_phases(states) if st != ContactState.UNKNOWN]


def _hops(phases, fps):
    """Every flight that starts and ends on the ground is a rep."""
    out = []
    for i in range(1, len(phases) - 1):
        s, e, st = phases[i]
        if st != ContactState.IN_AIR:
            continue
        before, after = phases[i - 1], phases[i + 1]
        if before[2] != ContactState.ON_GROUND or after[2] != ContactState.ON_GROUND:
            continue
        flight = (e - s + 1) / fps
        contact = (before[1] - before[0] + 1) / fps
        # The first contact is usually standing; it is not a rebound.
        rebound = contact <= 0.5
        h = _h(flight)
        out.append({
            "rep": len(out) + 1,
            "takeoff_frame": int(s),
            "landing_frame": int(e + 1),
            "flight_ms": round(flight * 1000, 1),
            "contact_ms": round(contact * 1000, 1) if rebound else None,
            "height_cm": round(h * 100, 1),
            "rsi": round(h / contact, 2) if rebound else None,
        })
    return out


def jump_analysis(frames_data, n_kpts: int, fps: float, frame_h: float, frame_w: float) -> dict:
    kp = _kp(frames_data, n_kpts)
    n = len(kp)
    foot_y, foot_vis = _mean_y(kp, list(FOOT))
    hip_y, _ = _mean_y(kp, list(HIPS))
    foot_y, hip_y = _fill(foot_y), _fill(hip_y)
    if foot_y is None or hip_y is None or n < 10:
        return {"source": "Kinemotion", "error": "athlete not tracked"}
    # Kinemotion works in normalised image coordinates (0..1, y down).
    foot_n, hip_n = foot_y / frame_h, hip_y / frame_h

    avg_vis = float(np.mean(foot_vis))
    first = foot_n[: max(3, int(fps * 0.3))]
    chars = VideoCharacteristics(
        fps=fps,
        frame_count=n,
        avg_visibility=avg_vis,
        position_variance=float(np.var(foot_n)),
        has_stable_period=bool(np.std(first) < 0.01),
        tracking_quality=analyze_tracking_quality(avg_vis),
    )
    p = auto_tune_parameters(chars, QualityPreset.BALANCED)
    win = p.smoothing_window
    foot_s, hip_s = _smooth(foot_n, win), _smooth(hip_n, win)

    out: dict = {"source": "Kinemotion", "fps": fps, "n_frames": n, "body_px": body_px(kp)}

    states = detect_ground_contact(
        foot_s, velocity_threshold=p.velocity_threshold, min_contact_frames=p.min_contact_frames,
        visibility_threshold=p.visibility_threshold, visibilities=foot_vis,
        window_length=win, polyorder=p.polyorder,
    )
    phases = _phases(states)

    # Repeated hops / RSI: one row per rep.
    hops = _hops(phases, fps)
    out["hops"] = {"reps": len(hops), "list": hops}

    # Drop jump (off the box): Kinemotion's drop-jump pipeline.
    try:
        m = calculate_drop_jump_metrics(
            states, foot_s, fps, velocity_threshold=p.velocity_threshold,
            smoothing_window=win, polyorder=p.polyorder, use_curvature=True,
        )
        if m.ground_contact_time and m.flight_time:
            h = _h(m.flight_time)
            out["drop"] = {
                "contact_ms": round(m.ground_contact_time * 1000, 1),
                "flight_ms": round(m.flight_time * 1000, 1),
                "height_cm": round(h * 100, 1),
                "rsi": round(h / m.ground_contact_time, 2),
                "contact_start_frame": m.contact_start_frame,
                "contact_end_frame": m.contact_end_frame,
                "landing_frame": m.flight_end_frame,
            }
    except Exception as e:  # noqa: BLE001 - report, don't fail the upload
        out["drop_error"] = str(e)

    # Vertical (countermovement) jump: hip path, foot path for landing.
    try:
        ph = detect_cmj_phases(hip_s, fps, window_length=win, polyorder=p.polyorder, landing_positions=foot_s)
        if ph is not None:
            standing_end, lowest, takeoff, landing = ph
            vel = compute_signed_velocity(hip_s, window_length=win, polyorder=p.polyorder)
            cm = calculate_cmj_metrics(hip_s, vel, standing_end, lowest, takeoff, landing, fps, tracking_method="hip_hybrid")
            flight = (landing - takeoff) / fps
            out["cmj"] = {
                "height_cm": round(_h(flight) * 100, 1),
                "flight_ms": round(flight * 1000, 1),
                "eccentric_ms": round(cm.eccentric_duration * 1000, 1) if cm.eccentric_duration else None,
                "concentric_ms": round(cm.concentric_duration * 1000, 1) if cm.concentric_duration else None,
                "depth_px": round(float(cm.countermovement_depth) * frame_h, 1),
                "takeoff_frame": round(float(takeoff), 2),
                "landing_frame": round(float(landing), 2),
                "lowest_frame": round(float(lowest), 2),
            }
    except Exception as e:  # noqa: BLE001
        out["cmj_error"] = str(e)

    # Broad jump: longest flight; rear toe at takeoff to rear heel at landing.
    air = [ph for ph in phases if ph[2] == ContactState.IN_AIR]
    if air:
        s, e, _ = max(air, key=lambda a: a[1] - a[0])
        tf, lf = max(0, s - 1), min(n - 1, e + 1)
        hx = np.nanmean(np.where(kp[:, list(HIPS), 2] >= MIN_SCORE, kp[:, list(HIPS), 0], np.nan), axis=1)
        dirn = np.sign(np.nanmean(hx[lf:]) - np.nanmean(hx[:tf + 1])) or 1.0

        def pts(f, idx):
            ok = kp[f, idx, 2] >= MIN_SCORE
            return kp[f, idx, 0][ok]

        toes, heels = pts(tf, list(TOES)), pts(lf, list(HEELS))
        if len(toes) and len(heels):
            # rear-most toe at takeoff, rear-most heel at landing
            t = toes.min() if dirn > 0 else toes.max()
            h = heels.min() if dirn > 0 else heels.max()
            out["broad"] = {
                "distance_px": round(float(abs(h - t)), 1),
                "flight_ms": round((e - s + 1) / fps * 1000, 1),
                "takeoff_frame": int(tf),
                "landing_frame": int(lf),
            }
    return out
