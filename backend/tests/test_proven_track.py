import numpy as np

from proven_track import centre, pick_athlete


def person(x, y, n=133):
    kp = np.zeros((n, 2))
    kp[:, 0] = x
    kp[:, 1] = y
    sc = np.full(n, 0.9)
    return kp, sc


def test_picks_the_runner_not_the_bystander():
    # Bystander stands at x=300 and is listed FIRST every frame (what SprintLab kept).
    # Runner starts at x=100 and moves 15 px per frame.
    frames = [[person(300, 400), person(100 + 15 * f, 420)] for f in range(60)]
    choice = pick_athlete(frames, frame_w=1280, fps=60)
    assert all(c == 1 for c in choice)


def test_runner_survives_missed_frames_and_order_swaps():
    frames = []
    for f in range(60):
        runner = person(100 + 15 * f, 420)
        stander = person(900, 380)
        if 20 <= f < 24:
            frames.append([stander])  # runner missed for 4 frames
        elif f % 2:
            frames.append([runner, stander])
        else:
            frames.append([stander, runner])
    choice = pick_athlete(frames, frame_w=1280, fps=60)
    for f in range(60):
        if 20 <= f < 24:
            assert choice[f] is None
        else:
            assert choice[f] == (0 if f % 2 else 1)


def test_empty():
    assert pick_athlete([[], []], 1280, 30) == [None, None]


def test_duplicate_detections_do_not_split_the_runner():
    frames = []
    for f in range(60):
        ps = [person(300, 400), person(100 + 15 * f, 420)]
        if f % 3 == 0:
            ps.append(person(101 + 15 * f, 421))  # the detector finds the runner twice
        frames.append(ps)
    choice = pick_athlete(frames, frame_w=1280, fps=60)
    assert all(c in (1, 2) for c in choice)


def test_runner_passing_an_occluded_bystander_is_not_swapped():
    # Bystander stands at x=300 and vanishes while the runner covers them;
    # the runner must be followed from the start, not the bystander.
    W, n = 1280, 60
    frames = []
    for f in range(n):
        rx = 60 + 15 * f
        ps = []
        if not (14 <= f <= 22):
            ps.append(person(300, 400))
        ps.append(person(rx, 405))
        frames.append(ps)
    choice = pick_athlete(frames, W, 30)
    xs = [centre(*frames[f][c])[0] for f, c in enumerate(choice) if c is not None]
    assert len(xs) >= n - 2
    assert all(abs(x - (60 + 15 * f)) < 5 for f, x in enumerate(xs[:10]))


def test_jumper_beats_a_bystander_standing_still():
    W, n = 1280, 90
    frames = []
    for f in range(n):
        lift = 120 * np.sin(np.pi * (f - 30) / 30) if 30 <= f < 60 else 0.0
        frames.append([person(300, 400), person(800, 420 - lift)])
    choice = pick_athlete(frames, W, 30)
    assert sum(c == 1 for c in choice) >= n - 5
