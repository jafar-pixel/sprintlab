import numpy as np

from proven_people import build_people, match_people, to_mp33, track_everyone

W, H = 1920.0, 1080.0


def person(cx, cy, s=1.0):
    kp = np.zeros((133, 2))
    sc = np.zeros(133)
    pts = {0: (0, -300), 1: (-10, -310), 2: (10, -310), 3: (-20, -300), 4: (20, -300), 5: (-40, -220), 6: (40, -220),
           7: (-50, -150), 8: (50, -150), 9: (-55, -90), 10: (55, -90), 11: (-25, 0), 12: (25, 0), 13: (-25, 120), 14: (25, 120),
           15: (-25, 240), 16: (25, 240), 17: (-15, 255), 19: (-35, 250), 20: (35, 255), 22: (15, 250)}
    for i, (dx, dy) in pts.items():
        kp[i] = (cx + dx * s, cy + dy * s)
        sc[i] = 0.9
    return kp, sc


def test_layout_matches_the_studio():
    kp, sc = person(960, 540)
    k = to_mp33(kp, sc, W, H)
    assert len(k) == 99
    assert abs((k[69] + k[72]) / 2 - 0.5) < 1e-3          # hips → 23/24
    assert abs(k[27 * 3 + 1] - (540 + 240) / H) < 1e-3    # left ankle → 27
    assert k[9 * 3 + 2] == 0.0                            # mouth not available


def test_everyone_numbered_left_to_right_and_joined_through_a_gap():
    fps = 30.0
    frames = []
    for f in range(90):
        ps = [person(1500, 500), person(900, 520)]                 # two standing still
        if not (40 <= f < 50):                                      # runner hidden for 10 frames
            ps.append(person(200 + f * 15, 560))
        frames.append(ps)
    pieces = track_everyone(frames, W, fps)
    assert len(pieces) == 3
    rows = build_people(frames, W, H, fps, 'test')
    assert [r['no'] for r in rows] == [1, 2, 3]
    xs = [r['mean_x'] for r in rows]
    assert xs == sorted(xs)
    runner = max(rows, key=lambda r: max(r['members']) - min(r['members']))  # the one who moved through the clip
    assert sum(1 for fr in runner['track']['frames'] if fr['k']) == 80


def test_high_frame_rate_is_thinned_to_30():
    frames = [[person(500 + f, 500)] for f in range(120)]
    rows = build_people(frames, W, H, 120.0, 'test')
    assert rows[0]['track']['fps'] == 30.0
    assert len(rows[0]['track']['frames']) == 30


def test_faces_name_one_athlete_each_and_only_when_sure():
    rng = np.random.default_rng(1)
    a, b = rng.normal(size=128), rng.normal(size=128)
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    near = lambda v: (v + rng.normal(scale=0.05, size=128)) / np.linalg.norm(v + rng.normal(scale=0.05, size=128))
    people = {1: [near(a) for _ in range(5)], 2: [near(b) for _ in range(5)], 3: [rng.normal(size=128) / 11.3 for _ in range(5)]}
    out = match_people(people, {'mark': [a], 'liz': [b]})
    assert out[1][0] == 'mark' and out[2][0] == 'liz'
    assert 3 not in out


def test_two_skeletons_on_one_body_are_one_person():
    frames = []
    for f in range(60):
        a = person(800, 540)
        dup = (a[0] + np.array([6.0, -4.0]), a[1] * 0.8)            # the model's second, slightly-off skeleton
        frames.append([a, dup, person(1400, 540)] if f % 3 else [a, person(1400, 540)])
    rows = build_people(frames, W, H, 30.0, 'test')
    assert len(rows) == 2


def test_sprinter_out_of_the_blocks_keeps_one_number_past_people_standing_by():
    fps, frames = 30.0, []
    for f in range(120):
        ps = [person(700, 520, 0.9), person(1000, 500, 0.9), person(1300, 520, 0.9)]   # athletes waiting behind
        x = 300 + 0.6 * f * f if f < 40 else 300 + 960 + 48 * (f - 40)                 # accelerates, then holds speed
        if x < 1900:
            ps.append(person(x, 640, 0.7 + min(f, 30) / 100))                           # rises from the crouch
        frames.append(ps)
    rows = build_people(frames, W, H, fps, 'test')
    assert len(rows) == 4
    runner = max(rows, key=lambda r: np.ptp([fr['k'][69] for fr in r['track']['frames'] if fr['k']]))   # the one who travelled
    seen = sum(1 for fr in runner['track']['frames'] if fr['k'])
    assert seen >= 0.9 * sum(1 for f in range(120) if (300 + 0.6 * f * f if f < 40 else 1260 + 48 * (f - 40)) < 1900)


def test_hidden_for_over_a_second_comes_back_with_the_same_number():
    fps, frames = 30.0, []
    for f in range(150):
        ps = [person(1600, 520)]
        if not (50 <= f < 90):                     # 1.3 s behind a group
            ps.append(person(300 + f * 6, 540))
        frames.append(ps)
    rows = build_people(frames, W, H, fps, 'test')
    assert len(rows) == 2


def test_two_athletes_standing_shoulder_to_shoulder_stay_two():
    frames = [[person(900, 540), person(1040, 540)] for _ in range(60)]
    rows = build_people(frames, W, H, 30.0, 'test')
    assert len(rows) == 2


def test_numbers_are_locked_where_athletes_stand_still_at_the_start():
    fps, frames = 30.0, []
    for f in range(120):
        ps = [person(1000, 520), person(1500, 520)]
        ps.append(person(300 + max(0, f - 20) * 14, 560))          # far left, waits 20 frames, then runs past both
        if f >= 60:
            ps.append(person(100, 500))                             # walks in later, at the far left
        frames.append(ps)
    rows = build_people(frames, W, H, fps, 'test')
    starts = {r['no']: next(fr['k'][69] for fr in r['track']['frames'] if fr['k']) for r in rows}
    assert abs(starts[1] - (300 - 25) / W) < 0.02                  # the runner was leftmost when still → #1, kept to the end
    assert abs(starts[2] - (1000 - 25) / W) < 0.02
    assert abs(starts[3] - (1500 - 25) / W) < 0.02
    assert abs(starts[4] - (100 - 25) / W) < 0.02                  # the late arrival comes after everyone who started
    runner = next(r for r in rows if r['no'] == 1)
    assert sum(1 for fr in runner['track']['frames'] if fr['k']) >= 110
