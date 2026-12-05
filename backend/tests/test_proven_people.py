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
