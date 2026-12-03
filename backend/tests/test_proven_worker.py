import numpy as np
from proven_worker import body_px, summarize, travel_speed_px


def runner(n=60, fps=30.0, speed_px=300.0, height_px=400.0):
    """A stick figure moving right at speed_px per second."""
    frames = []
    for i in range(n):
        x0 = 100 + speed_px * i / fps
        f = [0.0] * (133 * 3)
        def put(k, x, y):
            f[k * 3:k * 3 + 3] = [x, y, 0.9]
        put(0, x0, 100)                       # nose
        put(11, x0 - 10, 100 + height_px * 0.45)
        put(12, x0 + 10, 100 + height_px * 0.45)
        put(15, x0 - 10, 100 + height_px / 1.07)
        put(16, x0 + 10, 100 + height_px / 1.07)
        frames.append(f)
    return frames


def test_body_and_speed():
    fr = runner()
    assert abs(body_px(fr) - 400) < 1
    assert abs(travel_speed_px(fr, 30.0) - 300) < 1


def test_summary_speed_in_metres():
    fr = runner(speed_px=400, height_px=400)  # one body height per second
    m = summarize(fr, 30.0, None, None, height_m=1.8)
    assert abs(m['speed_ms'] - 1.8) < 0.02
    assert m['tracked_pct'] == 100
    assert m['duration_s'] == 2.0


def test_summary_angles_and_jumps():
    s2d = {'angles': {'Right knee': list(np.linspace(40, 170, 50))}}
    jumps = {'hops': {'list': [{'height_cm': 20, 'contact_ms': 200, 'rsi': 1.0}, {'height_cm': 25, 'contact_ms': 180, 'rsi': 1.4}]},
             'cmj': {'height_cm': 40.5, 'flight_ms': 575}}
    m = summarize(runner(), 30.0, s2d, jumps, None)
    assert 'speed_ms' not in m
    assert m['right_knee_range'] > 100
    assert m['hop_reps'] == 2 and m['hop_best_height_cm'] == 25 and m['hop_best_rsi'] == 1.4
    assert m['cmj_height_cm'] == 40.5
