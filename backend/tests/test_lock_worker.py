import proven_lock
import proven_worker
from tests.test_proven_lock import BLACK, WHITE, clip
from tests.test_proven_people import H, W


class FakeDB:
    def __init__(self):
        self.patches = []

    def get(self, table, params):
        if table == 'proven_clip_people' and params.get('engine') == 'eq.lock-pending':
            return [{'video_id': 'v1'}]
        if table == 'proven_clip_people':
            return [{'person_no': 101, 'engine': 'lock-pending', 'track': {'seeds': [{'t': 0, 'x': 300 / W, 'y': 560 / H}]}}]
        if table == 'videos':
            return [{'id': 'v1', 'storage_path': 'coach/clip.mp4'}]
        return []

    def patch(self, table, params, body):
        self.patches.append((table, params, body))
        return [body]

    def download(self, path, dst):
        open(dst, 'wb').close()


def test_lock_job_follows_the_tapped_athlete_and_saves_her_track(monkeypatch):
    per_frame, looks = clip(40, [(lambda f: (300 + f * 10, 560), WHITE), (lambda f: (1500 - f * 10, 560), BLACK)])
    monkeypatch.setattr(proven_lock, 'scan_video', lambda tracker, path: (per_frame, looks, [(0, 0)] * 40, 30.0, int(W), int(H)))
    db = FakeDB()
    assert proven_worker.lock_one(db, tracker=None) is True
    (table, params, body), = db.patches
    assert table == 'proven_clip_people' and params['person_no'] == 'eq.101'
    assert body['engine'] == 'lock' and body['coverage'] > 0.95
    assert body['track']['camera'] == {'moving': False}
