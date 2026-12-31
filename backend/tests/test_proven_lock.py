import numpy as np

from proven_lock import camera_moves, lock_rows, look_gap
from tests.test_proven_people import H, W, person


def wear(top: int, shorts: int):
    a, b = np.zeros(96), np.zeros(96)
    a[top] = 1.0
    b[shorts] = 1.0
    return [a, b]


WHITE, BLACK, GREEN = wear(5, 40), wear(60, 61), wear(20, 61)


def clip(n, people):
    """people: [(fn(f) → (x, y) or None, look)] → per_frame, looks"""
    per_frame, looks = [], []
    for f in range(n):
        ps, ls = [], []
        for pos, lk in people:
            p = pos(f)
            if p is not None:
                ps.append(person(*p))
                ls.append(lk)
        per_frame.append(ps)
        looks.append(ls)
    return per_frame, looks


def test_clothes_tell_two_crossing_athletes_apart():
    fps = 30.0
    # white runs left → right past black, who runs right → left; they cross at frame 40 on the same spot
    per_frame, looks = clip(80, [(lambda f: (300 + f * 15, 560), WHITE), (lambda f: (1500 - f * 15, 560), BLACK)])
    rows = lock_rows(per_frame, looks, [(0, 0)] * 80, [{'no': 101, 'seeds': [{'t': 0, 'x': 300 / W, 'y': 560 / H}]}], fps, W, H, 'test')
    xs = [fr['k'][69] for fr in rows[0]['track']['frames'] if fr['k']]
    assert len(xs) >= 75
    assert all(b >= a - 0.01 for a, b in zip(xs, xs[1:]))            # always moving right: never jumped to black


def test_hidden_athlete_is_a_gap_not_someone_else():
    fps = 30.0
    per_frame, looks = clip(90, [(lambda f: None if 30 <= f < 60 else (300 + f * 10, 560), WHITE),
                                 (lambda f: (900, 560), GREEN)])      # a different athlete stands in the way
    rows = lock_rows(per_frame, looks, [(0, 0)] * 90, [{'no': 101, 'seeds': [{'t': 0, 'x': 300 / W, 'y': 560 / H}]}], fps, W, H, 'test')
    fr = rows[0]['track']['frames']
    assert all(fr[f]['k'] is None for f in range(30, 60))              # gap while hidden
    assert fr[70]['k'] is not None                                     # picked up again by her clothes
    assert abs(fr[70]['k'][69] - (300 + 700 - 25) / W) < 0.02


def test_tap_from_the_middle_tracks_both_ways_and_two_locks_never_share_a_body():
    fps = 30.0
    per_frame, looks = clip(60, [(lambda f: (400 + f * 8, 560), WHITE), (lambda f: (500 + f * 8, 560), BLACK)])
    locks = [{'no': 101, 'seeds': [{'t': 1.0, 'x': 640 / W, 'y': 560 / H}]}, {'no': 102, 'seeds': [{'t': 1.0, 'x': 740 / W, 'y': 560 / H}]}]
    rows = lock_rows(per_frame, looks, [(0, 0)] * 60, locks, fps, W, H, 'test')
    for r in rows:
        assert r['coverage'] > 0.95
    a = [fr['k'][69] for fr in rows[0]['track']['frames']]
    b = [fr['k'][69] for fr in rows[1]['track']['frames']]
    assert all(y > x for x, y in zip(a, b))                            # black always the one on the right


def test_camera_pan_is_noticed_but_a_shake_is_not():
    assert camera_moves([(0, 0)] + [(12.0, 0.5)] * 100, W)
    assert not camera_moves([(0, 0)] + [(1.0 * (-1) ** i, 0.5) for i in range(100)], W)


def test_same_clothes_are_close_and_different_far():
    assert look_gap(WHITE, WHITE) < 0.05
    assert look_gap(WHITE, BLACK) > 0.9


def test_far_away_start_is_filled_by_reading_pose_in_the_box():
    """The detector only sees the athlete from frame 30 (too small before). Reading the pose inside the box
    where they must be fills frames 0–29, and a box with nobody in it adds nothing."""
    from proven_lock import refine_members
    fps = 30.0
    pos = lambda f: (300 + f * 12, 600)  # noqa: E731
    size = lambda f: 0.4 + f * 0.01      # noqa: E731
    per_frame = [[person(*pos(f), size(f))] if f >= 30 else [] for f in range(60)]
    looks = [[None] * len(p) for p in per_frame]
    members = {f: 0 for f in range(30, 60)}
    asked = []

    def pose_at(f, box):
        asked.append(f)
        x, y = pos(f)
        if not (box[0] <= x <= box[2] and box[1] <= y <= box[3]):
            return None
        return person(x, y, size(f))

    added = refine_members(members, per_frame, looks, pose_at, fps, W, H)
    assert added == 30 and all(f in members for f in range(60))
    # nobody there: nothing added
    per_frame2 = [[person(*pos(f), size(f))] if f >= 30 else [] for f in range(60)]
    m2 = {f: 0 for f in range(30, 60)}
    assert refine_members(m2, per_frame2, [[None] * len(p) for p in per_frame2], lambda f, b: None, fps, W, H) == 0
    assert min(m2) == 30


def test_someone_else_in_the_box_is_not_taken():
    from proven_lock import refine_members
    fps = 30.0
    per_frame = [[person(300 + f * 12, 600, 0.7)] if f >= 10 else [] for f in range(40)]
    members = {f: 0 for f in range(10, 40)}
    # the box holds a much bigger person standing nearer the camera
    big = lambda f, box: person((box[0] + box[2]) / 2, (box[1] + box[3]) / 2 + 40, 1.6)  # noqa: E731
    assert refine_members(members, per_frame, [[None] * len(p) for p in per_frame], big, fps, W, H) == 0
