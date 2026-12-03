"""Synthetic side-on jumper: known flight and contact times in, the same out."""
import numpy as np
import pytest

from proven_jumps import jump_analysis

FPS, H, W, PPM = 120.0, 1080, 1920, 360.0  # px per metre
BASE = {5: (960, 450), 6: (962, 450), 11: (960, 700), 12: (962, 700), 13: (965, 850), 14: (967, 850),
        15: (960, 1000), 16: (962, 1000), 17: (985, 1005), 20: (987, 1005), 19: (950, 1005), 22: (952, 1005)}


def frames_from(lift_px, dx_px=None, n_kpts=133):
    rows = []
    for i, lift in enumerate(lift_px):
        dx = 0 if dx_px is None else dx_px[i]
        kp = np.zeros((n_kpts, 3))
        for k, (x, y) in BASE.items():
            kp[k] = (x + dx, y - lift, 0.95)
        rows.append(list(kp.ravel()) + [0.0] * n_kpts * 3)
    return rows


def flight(t_flight):
    n = int(round(t_flight * FPS))
    v0 = 9.81 * t_flight / 2
    t = np.arange(1, n) / FPS
    return list((v0 * t - 9.81 * t * t / 2) * PPM)


def still(sec):
    return [0.0] * int(round(sec * FPS))


def test_repeated_hops_count_reps_and_rsi():
    lift = still(1.0)
    for _ in range(5):
        lift += flight(0.40) + still(0.20)
    lift += still(0.8)
    r = jump_analysis(frames_from(lift), 133, FPS, H, W)
    hops = r["hops"]
    assert hops["reps"] == 5
    for h in hops["list"]:
        assert h["flight_ms"] == pytest.approx(400, abs(25))
        assert h["height_cm"] == pytest.approx(19.6, abs=2.5)
    for h in hops["list"][1:]:
        assert h["contact_ms"] == pytest.approx(200, abs=25)
        assert h["rsi"] == pytest.approx(0.98, abs=0.2)


def test_broad_jump_distance_in_pixels():
    lift = still(1.0) + flight(0.5) + still(1.0)
    n = len(lift)
    a, b = int(1.0 * FPS), int(1.0 * FPS) + len(flight(0.5))
    dx = [0.0] * a + list(np.linspace(0, 2.4 * PPM, b - a)) + [2.4 * PPM] * (n - b)
    r = jump_analysis(frames_from(lift, dx), 133, FPS, H, W)
    # toe-at-takeoff to heel-at-landing: travel minus the foot length (35 px)
    assert r["broad"]["distance_px"] == pytest.approx(2.4 * PPM - 35, abs=20)
    assert r["body_px"] == pytest.approx(150 + 150 + 250, abs=5)


UPPER = {5, 6, 11, 12, 13, 14}


def frames_body(lift_px, squat_px):
    rows = []
    for lift, sq in zip(lift_px, squat_px):
        kp = np.zeros((133, 3))
        for k, (x, y) in BASE.items():
            kp[k] = (x, y - lift + (sq if k in UPPER else 0), 0.95)
        rows.append(list(kp.ravel()) + [0.0] * 133 * 3)
    return rows


def test_countermovement_jump_height():
    down = int(0.4 * FPS)
    up = int(0.25 * FPS)
    squat = still(1.0) + list(0.25 * PPM * np.sin(np.linspace(0, np.pi / 2, down))) \
        + list(0.25 * PPM * np.cos(np.linspace(0, np.pi / 2, up)))
    fl = flight(0.5)
    lift = [0.0] * len(squat) + fl + still(1.0)
    squat = squat + [0.0] * (len(fl) + int(FPS))
    r = jump_analysis(frames_body(lift, squat), 133, FPS, H, W)
    assert r["cmj"]["height_cm"] == pytest.approx(30.7, abs=4)
    assert r["cmj"]["flight_ms"] == pytest.approx(500, abs=40)


def test_drop_jump_contact_and_rsi():
    box = 0.305 * PPM  # 12 in box
    t_fall = (2 * 0.305 / 9.81) ** 0.5
    t = np.arange(1, int(t_fall * FPS) + 1) / FPS
    fall = list(box - 9.81 * t * t / 2 * PPM)
    lift = [box] * int(1.0 * FPS) + fall + still(0.22) + flight(0.45) + still(1.0)
    r = jump_analysis(frames_from(lift), 133, FPS, H, W)
    d = r["drop"]
    assert d["contact_ms"] == pytest.approx(220, abs=30)
    assert d["flight_ms"] == pytest.approx(450, abs=30)
    assert d["rsi"] == pytest.approx(0.248 / 0.22, abs=0.25)
