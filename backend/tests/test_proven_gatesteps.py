import numpy as np

from proven_gatesteps import contacts_from_track

FPS = 120.0


def test_alternating_contacts_are_found_with_their_times():
    # 4.5 steps/s: each foot down 0.10 s, then up for 0.344 s
    n = int(2.0 * FPS)
    t = np.arange(n) / FPS
    kp = np.zeros((n, 26, 2))
    sc = np.full((n, 26), 0.9)
    period = 2 / 4.5
    for foot, idx, phase in (("left", (15, 20, 24), 0.0), ("right", (16, 21, 25), period / 2)):
        tt = (t - phase) % period
        down = tt < 0.10
        lift = np.where(down, 0.0, 60 * np.sin(np.pi * (tt - 0.10) / (period - 0.10)))
        for i in idx:
            kp[:, i, 1] = 700 - lift
    c = contacts_from_track(kp, sc, t)
    inner = [x for x in c if 0.3 < x["on"] < 1.7]
    assert len(inner) >= 5
    feet = [x["foot"] for x in inner]
    assert all(a != b for a, b in zip(feet, feet[1:]))
    for x in inner:
        assert abs((x["off"] - x["on"]) - 0.10) < 0.03
    gaps = np.diff([x["on"] for x in inner])
    assert abs(np.mean(gaps) - period / 2) < 0.01
