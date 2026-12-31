"""PROVEN analysis queue.

Athletes record on their phones; the clip goes to their private library in
Supabase with analysis_status='queued'. This worker runs inside the PROVEN
container on AiQ, picks queued training clips, runs the same pose engine
(athlete tracking, Sports2D angles, Kinemotion jumps) and writes the result
to proven_video_analyses as 'needs_verification' for the coach to check.

The AiQ server never has to be reachable from the internet: it only calls out.

Needs two environment variables (set in docker-compose via an .env file that
is NOT committed):
    SUPABASE_URL=https://<project>.supabase.co
    SUPABASE_SERVICE_KEY=<service role key>
Without them the worker does not start.
"""
from __future__ import annotations

import math
import os
import tempfile
import threading
import time
import traceback
from datetime import datetime, timezone

import numpy as np
import requests

POLL_S = float(os.environ.get('PROVEN_WORKER_POLL_S', '20'))
BUCKET = 'videos'

# Body landmarks (COCO order inside the 133-point Wholebody set).
L_SH, R_SH, L_HIP, R_HIP, L_ANK, R_ANK, NOSE = 5, 6, 11, 12, 15, 16, 0


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ── pure summary (unit tested) ─────────────────────────────────────────────
def _pt(frame: list[float], i: int, min_score: float = 0.3):
    x, y, s = frame[i * 3: i * 3 + 3]
    return (x, y) if s >= min_score and (x or y) else None


def body_px(frames: list[list[float]]) -> float | None:
    """Median nose-to-ankle height in pixels, scaled to full standing height."""
    hs = []
    for f in frames:
        n = _pt(f, NOSE)
        a = [p for p in (_pt(f, L_ANK), _pt(f, R_ANK)) if p]
        if n and a:
            hs.append(max(p[1] for p in a) - n[1])
    hs = [h for h in hs if h > 0]
    return float(np.median(hs)) * 1.07 if len(hs) >= 5 else None


def travel_speed_px(frames: list[list[float]], fps: float) -> float | None:
    """Horizontal hip speed over the middle 60% of the tracked frames (px/s)."""
    xs, ts = [], []
    for i, f in enumerate(frames):
        l, r = _pt(f, L_HIP), _pt(f, R_HIP)
        if l and r:
            xs.append((l[0] + r[0]) / 2)
            ts.append(i / fps)
    if len(xs) < 10:
        return None
    n = len(xs)
    a, b = int(n * 0.2), int(n * 0.8)
    if b - a < 5:
        return None
    slope = np.polyfit(ts[a:b], xs[a:b], 1)[0]
    return abs(float(slope))


def summarize(frames: list[list[float]], fps: float, s2d: dict | None, jumps: dict | None,
              height_m: float | None) -> dict:
    """Flat {metric: number} for comparing two recordings of the same drill."""
    m: dict[str, float] = {}
    tracked = sum(1 for f in frames if any(f[:51]))
    m['duration_s'] = round(len(frames) / fps, 2) if fps else 0
    m['tracked_pct'] = round(100 * tracked / len(frames), 1) if frames else 0
    bp = body_px(frames)
    sp = travel_speed_px(frames, fps)
    if sp is not None and bp and height_m:
        m['speed_ms'] = round(sp * height_m / bp, 2)
    if s2d and isinstance(s2d.get('angles'), dict):
        for name, vals in s2d['angles'].items():
            v = [x for x in vals if x is not None and not (isinstance(x, float) and math.isnan(x))]
            if len(v) < 5:
                continue
            key = name.strip().lower().replace(' ', '_')
            lo, hi = float(np.percentile(v, 5)), float(np.percentile(v, 95))
            m[f'{key}_min'] = round(lo, 1)
            m[f'{key}_max'] = round(hi, 1)
            m[f'{key}_range'] = round(hi - lo, 1)
    if jumps and not jumps.get('error'):
        hops = (jumps.get('hops') or {}).get('list') or []
        if hops:
            m['hop_reps'] = len(hops)
            m['hop_best_height_cm'] = max(h['height_cm'] for h in hops)
            cts = [h['contact_ms'] for h in hops if h.get('contact_ms')]
            rs = [h['rsi'] for h in hops if h.get('rsi')]
            if cts:
                m['hop_avg_contact_ms'] = round(float(np.mean(cts)), 1)
            if rs:
                m['hop_best_rsi'] = max(rs)
        for k in ('drop', 'cmj'):
            j = jumps.get(k) or {}
            for f in ('height_cm', 'contact_ms', 'flight_ms', 'rsi'):
                if isinstance(j.get(f), (int, float)):
                    m[f'{k}_{f}'] = float(j[f])
    return m


# ── pose run ───────────────────────────────────────────────────────────────
def persons_from_video(tracker, path: str):
    """Everyone the pose model sees, every frame: ([[(kp2, scores), …] per frame], fps, w, h)."""
    import cv2
    cap = cv2.VideoCapture(path)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    persons_per_frame = []
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        _k3, scores, _simcc, k2 = tracker(frame)
        persons_per_frame.append([(np.asarray(k2[i]), np.asarray(scores[i])) for i in range(min(len(k2), len(scores)))])
    cap.release()
    return persons_per_frame, float(fps), w, h


def pose_frames(tracker, path: str):
    from proven_track import pick_athlete

    persons_per_frame, fps, w, h = persons_from_video(tracker, path)
    n = 133
    choice = pick_athlete(persons_per_frame, w, fps)
    frames = []
    for persons, pi in zip(persons_per_frame, choice):
        if pi is None:
            frames.append([0.0] * (n * 3))
            continue
        kp, sc = persons[pi]
        flat = []
        for (x, y), s in zip(kp, sc):
            flat.extend([float(x), float(y), float(s)])
        frames.append(flat)
    return frames, n, float(fps), w, h


# ── Supabase REST ──────────────────────────────────────────────────────────
class Supa:
    def __init__(self, url: str, key: str):
        self.url = url.rstrip('/')
        # Works with either key style: the newer secret key (sb_secret_…) goes in the
        # apikey header only; the older service_role key (a JWT, eyJ…) also as Bearer.
        self.h = {'apikey': key, 'Content-Type': 'application/json'}
        if key.startswith('eyJ'):
            self.h['Authorization'] = f'Bearer {key}'

    def get(self, table: str, params: dict):
        r = requests.get(f'{self.url}/rest/v1/{table}', headers=self.h, params=params, timeout=30)
        r.raise_for_status()
        return r.json()

    def patch(self, table: str, params: dict, body: dict):
        r = requests.patch(f'{self.url}/rest/v1/{table}', headers={**self.h, 'Prefer': 'return=representation'},
                           params=params, json=body, timeout=30)
        r.raise_for_status()
        return r.json()

    def insert(self, table: str, body: dict):
        r = requests.post(f'{self.url}/rest/v1/{table}', headers=self.h, json=body, timeout=30)
        r.raise_for_status()

    def delete(self, table: str, params: dict):
        r = requests.delete(f'{self.url}/rest/v1/{table}', headers=self.h, params=params, timeout=30)
        r.raise_for_status()

    def download(self, path: str, dst: str):
        with requests.get(f'{self.url}/storage/v1/object/{BUCKET}/{path}', headers=self.h, stream=True, timeout=300) as r:
            r.raise_for_status()
            with open(dst, 'wb') as f:
                for chunk in r.iter_content(1 << 20):
                    f.write(chunk)


def process_one(db: Supa, tracker) -> bool:
    rows = db.get('videos', {'select': 'id,athlete_id,storage_path', 'analysis_status': 'eq.queued',
                             'category': 'eq.training', 'order': 'analysis_requested_at.asc.nullsfirst', 'limit': '1'})
    if not rows:
        return False
    v = rows[0]
    # Claim it (only if nobody else did).
    if not db.patch('videos', {'id': f'eq.{v["id"]}', 'analysis_status': 'eq.queued'}, {'analysis_status': 'processing'}):
        return True
    ext = os.path.splitext(v['storage_path'])[1] or '.mp4'
    fd, tmp = tempfile.mkstemp(suffix=ext)
    os.close(fd)
    try:
        db.download(v['storage_path'], tmp)
        frames, n_kpts, fps, w, h = pose_frames(tracker, tmp)
        height_m = None
        if v.get('athlete_id'):
            body = db.get('proven_athlete_body', {'select': 'height_m', 'athlete_id': f'eq.{v["athlete_id"]}', 'limit': '1'})
            height_m = body[0]['height_m'] if body and body[0].get('height_m') else None
        s2d = jumps = None
        try:
            from proven_sports2d import sports2d_angles
            s2d = sports2d_angles(tmp, frames, n_kpts, fps, height_m or 1.75)
        except Exception as e:  # noqa: BLE001
            print(f'[worker] Sports2D skipped: {e}')
        try:
            from proven_jumps import jump_analysis
            jumps = jump_analysis(frames, n_kpts, fps, h, w)
        except Exception as e:  # noqa: BLE001
            jumps = {'error': str(e)}
        measurements = summarize(frames, fps, s2d, jumps, height_m)
        db.insert('proven_video_analyses', {
            'video_id': v['id'], 'athlete_id': v.get('athlete_id'), 'status': 'needs_verification',
            'pose_model': 'rtmlib-wholebody', 'frames_analyzed': len(frames), 'sample_fps': fps,
            'measurements': measurements,
        })
        db.patch('videos', {'id': f'eq.{v["id"]}'}, {
            'analysis_status': 'completed', 'analyzed_at': _now(), 'fps': fps, 'width': w, 'height': h,
            'duration_seconds': round(len(frames) / fps, 2) if fps else None,
        })
        print(f'[worker] analysed {v["id"]}: {len(frames)} frames')
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        try:
            db.patch('videos', {'id': f'eq.{v["id"]}'}, {'analysis_status': 'failed'})
            db.insert('proven_video_analyses', {'video_id': v['id'], 'athlete_id': v.get('athlete_id'),
                                                'status': 'failed', 'error': str(e)[:500]})
        except Exception:  # noqa: BLE001
            traceback.print_exc()
    finally:
        os.path.exists(tmp) and os.unlink(tmp)
    return True


# ── everyone in the clip (numbered, faces) ────────────────────────────────
MAX_PEOPLE_S = float(os.environ.get('PROVEN_PEOPLE_MAX_S', '90'))  # short training clips only
COLORS = ['#22D3EE', '#F97316', '#A3E635', '#F472B6', '#FACC15', '#818CF8', '#34D399', '#FB7185']
_faces = {'engine': None, 'failed': False}


def face_engine():
    """Face models load once; if they can't (no internet on first start) people stay numbered."""
    if _faces['engine'] is None and not _faces['failed']:
        try:
            from proven_people import Faces
            _faces['engine'] = Faces()
        except Exception as e:  # noqa: BLE001
            _faces['failed'] = True
            print(f'[worker] face matching off: {e}')
    return _faces['engine']


def consented_refs(db: Supa) -> dict:
    """athlete_id → [face descriptors], only for athletes with Face ID consent."""
    ok = [r['athlete_id'] for r in db.get('proven_face_consent', {'select': 'athlete_id', 'consent': 'eq.true'})]
    if not ok:
        return {}
    rows = db.get('proven_face_refs', {'select': 'athlete_id,embedding', 'athlete_id': f'in.({",".join(ok)})', 'limit': '2000'})
    refs: dict = {}
    for r in rows:
        e = np.asarray(r['embedding'], dtype=np.float64)
        n = np.linalg.norm(e)
        if n > 0:
            refs.setdefault(r['athlete_id'], []).append(e / n)
    return refs


PEOPLE_ENGINE = 'server-v2'   # numbers locked at the start, duplicate skeletons removed, longer re-joins


def requeue_old_people(db: Supa) -> int:
    """Clips numbered by an older tracker go back in the queue once (coach names are kept by position)."""
    # a clip that was mid-way when the server restarted would otherwise stay "processing" for ever (one worker per server)
    db.patch('videos', {'people_status': 'eq.processing'}, {'people_status': 'queued'})
    rows = db.get('proven_clip_people', {'select': 'video_id', 'and': f'(engine.neq.{PEOPLE_ENGINE},engine.not.like.lock*)'})
    ids = sorted({r['video_id'] for r in rows})
    for vid in ids:
        db.patch('videos', {'id': f'eq.{vid}', 'people_status': 'eq.done'}, {'people_status': 'queued'})
    return len(ids)


def lock_one(db: Supa, tracker) -> bool:
    """The coach tapped athletes to lock on to: follow only them through the clip (first in line — the coach is waiting)."""
    from proven_lock import lock_rows, scan_video

    pend = db.get('proven_clip_people', {'select': 'video_id', 'engine': 'eq.lock-pending', 'limit': '1'})
    if not pend:
        return False
    vid = pend[0]['video_id']
    locks = db.get('proven_clip_people', {'select': 'person_no,track,engine', 'video_id': f'eq.{vid}', 'engine': 'like.lock*', 'order': 'person_no'})
    vs = db.get('videos', {'select': 'id,storage_path', 'id': f'eq.{vid}'})
    path = (vs[0]['storage_path'] if vs else '') or ''

    def fail(msg: str):
        for r in locks:
            if r['engine'] == 'lock-pending':
                tr = dict(r.get('track') or {})
                tr['error'] = msg
                db.patch('proven_clip_people', {'video_id': f'eq.{vid}', 'person_no': f'eq.{r["person_no"]}'}, {'engine': 'lock-failed', 'track': tr})

    if not path or path.startswith('http'):
        fail('This clip is stored outside PROVEN, so the server cannot read it.')
        return True
    ext = os.path.splitext(path)[1] or '.mp4'
    fd, tmp = tempfile.mkstemp(suffix=ext)
    os.close(fd)
    try:
        db.download(path, tmp)
        per_frame, looks, shifts, fps, w, h = scan_video(tracker, tmp)
        spec = [{'no': r['person_no'], 'seeds': (r.get('track') or {}).get('seeds') or []} for r in locks]
        import cv2
        from proven_lock import box_pose
        cap = cv2.VideoCapture(tmp)

        def pose_at(f, box):
            cap.set(cv2.CAP_PROP_POS_FRAMES, f)
            ok, img = cap.read()
            return box_pose(tracker, img if ok else None, box)
        try:
            rows = lock_rows(per_frame, looks, shifts, spec, fps, w, h, 'rtmlib-wholebody→mp33·lock', pose_at=pose_at)
        finally:
            cap.release()
        for r in rows:
            body = {'engine': 'lock' if r['found'] else 'lock-failed', 'track': r['track'], 'coverage': r['coverage'],
                    'first_t': r['first_t'], 'last_t': r['last_t']}
            if not r['found']:
                body['track'] = {**r['track'], 'error': 'No athlete under that tap. Pause where they are clear of others and tap their body.'}
            db.patch('proven_clip_people', {'video_id': f'eq.{vid}', 'person_no': f'eq.{r["no"]}'}, body)
        print(f'[worker] locked {len(rows)} athlete(s) in {vid}')
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        try:
            fail(str(e)[:300])
        except Exception:  # noqa: BLE001
            traceback.print_exc()
    finally:
        os.path.exists(tmp) and os.unlink(tmp)
    return True


def people_one(db: Supa, tracker) -> bool:
    """Number everyone in the next clip that hasn't been done (new uploads first, then older clips)."""
    from proven_people import build_people, match_people, person_faces

    rows = db.get('videos', {'select': 'id,storage_path,athlete_id', 'or': '(people_status.is.null,people_status.eq.queued)',
                             'storage_path': 'not.is.null', 'order': 'created_at.desc', 'limit': '1'})
    if not rows:
        return False
    v = rows[0]
    if not db.patch('videos', {'id': f'eq.{v["id"]}', 'or': '(people_status.is.null,people_status.eq.queued)'}, {'people_status': 'processing'}):
        return True
    path = v['storage_path'] or ''
    if path.startswith('http'):
        db.patch('videos', {'id': f'eq.{v["id"]}'}, {'people_status': 'skipped', 'people_error': 'stored outside PROVEN'})
        return True
    ext = os.path.splitext(path)[1] or '.mp4'
    fd, tmp = tempfile.mkstemp(suffix=ext)
    os.close(fd)
    try:
        import cv2
        db.download(path, tmp)
        cap = cv2.VideoCapture(tmp)
        fps0 = cap.get(cv2.CAP_PROP_FPS) or 30.0
        n0 = cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0
        cap.release()
        if n0 and n0 / fps0 > MAX_PEOPLE_S:
            db.patch('videos', {'id': f'eq.{v["id"]}'}, {'people_status': 'skipped', 'people_error': f'longer than {int(MAX_PEOPLE_S)} s'})
            return True
        per_frame, fps, w, h = persons_from_video(tracker, tmp)
        people = build_people(per_frame, w, h, fps, 'rtmlib-wholebody→mp33')

        # who is who: faces (consent only), then names the coach already gave on this clip
        named = {}
        refs = consented_refs(db)
        fe = face_engine() if refs else None
        if fe and people:
            embs = {p['no']: person_faces(fe, tmp, per_frame, p['members']) for p in people}
            named = match_people(embs, refs)
        before = db.get('proven_clip_people', {'select': 'person_no,athlete_id,named_by,review,hidden,track', 'video_id': f'eq.{v["id"]}',
                                               'or': '(engine.is.null,engine.not.like.lock*)'})
        db.delete('proven_clip_people', {'video_id': f'eq.{v["id"]}', 'or': '(engine.is.null,engine.not.like.lock*)'})
        for p in people:
            row = {
                'video_id': v['id'], 'person_no': p['no'], 'review': True, 'hidden': False,
                'color': COLORS[(p['no'] - 1) % len(COLORS)], 'first_t': p['first_t'], 'last_t': p['last_t'],
                'coverage': p['coverage'], 'engine': PEOPLE_ENGINE, 'track': p['track'],
            }
            if p['no'] in named:
                row['athlete_id'], row['face_score'] = named[p['no']]
                row['named_by'] = 'face'
            else:
                # keep a name the coach gave before (same place in the frame)
                for b in before:
                    if b.get('named_by') == 'coach' and b.get('athlete_id') and _mean_x(b.get('track')) is not None \
                            and abs(_mean_x(b['track']) - p['mean_x']) < 0.06:
                        row['athlete_id'], row['named_by'], row['face_learned'] = b['athlete_id'], 'coach', False
                        row['review'], row['hidden'] = b.get('review', True), b.get('hidden', False)
                        break
            db.insert('proven_clip_people', row)
        db.patch('videos', {'id': f'eq.{v["id"]}'}, {'people_status': 'done', 'people_error': None})
        print(f'[worker] people {v["id"]}: {len(people)} numbered, {len(named)} named by face')
    except Exception as e:  # noqa: BLE001
        traceback.print_exc()
        try:
            db.patch('videos', {'id': f'eq.{v["id"]}'}, {'people_status': 'failed', 'people_error': str(e)[:300]})
        except Exception:  # noqa: BLE001
            traceback.print_exc()
    finally:
        os.path.exists(tmp) and os.unlink(tmp)
    return True


def _mean_x(track) -> float | None:
    try:
        xs = [(f['k'][69] + f['k'][72]) / 2 for f in track['frames'] if f.get('k')]
        return sum(xs) / len(xs) if xs else None
    except Exception:  # noqa: BLE001
        return None


def learn_one(db: Supa, tracker) -> bool:
    """When the coach names someone in a clip (athlete with consent), keep that face so they're recognised next time."""
    from proven_people import FACE_MODEL, person_faces

    ok = [r['athlete_id'] for r in db.get('proven_face_consent', {'select': 'athlete_id', 'consent': 'eq.true'})]
    if not ok:
        return False
    rows = db.get('proven_clip_people', {'select': 'video_id,person_no,athlete_id', 'named_by': 'eq.coach', 'face_learned': 'eq.false',
                                         'athlete_id': f'in.({",".join(ok)})', 'limit': '1'})
    if not rows:
        return False
    r = rows[0]
    key = {'video_id': f'eq.{r["video_id"]}', 'person_no': f'eq.{r["person_no"]}'}
    db.patch('proven_clip_people', key, {'face_learned': True})
    fe = face_engine()
    if not fe:
        return True
    v = db.get('videos', {'select': 'storage_path', 'id': f'eq.{r["video_id"]}'})
    path = v[0]['storage_path'] if v else None
    if not path or path.startswith('http'):
        return True
    ext = os.path.splitext(path)[1] or '.mp4'
    fd, tmp = tempfile.mkstemp(suffix=ext)
    os.close(fd)
    try:
        from proven_people import track_everyone
        db.download(path, tmp)
        per_frame, fps, w, h = persons_from_video(tracker, tmp)
        # find the same person again: the piece whose place matches the saved track
        saved = db.get('proven_clip_people', {'select': 'track', **key})
        sx = _mean_x(saved[0]['track']) if saved else None
        pieces = track_everyone(per_frame, w, fps)
        if sx is None or not pieces:
            return True
        best = min(pieces, key=lambda p: abs(float(np.mean([c[0] for c in p.centres.values()])) / w - sx))
        if abs(float(np.mean([c[0] for c in best.centres.values()])) / w - sx) > 0.06:
            return True
        embs = person_faces(fe, tmp, per_frame, best.members, samples=6)
        have = db.get('proven_face_refs', {'select': 'id', 'athlete_id': f'eq.{r["athlete_id"]}'})
        for e in embs[: max(0, 30 - len(have))]:
            db.insert('proven_face_refs', {'athlete_id': r['athlete_id'], 'embedding': [round(float(x), 6) for x in e],
                                           'model': FACE_MODEL, 'source_video': r['video_id']})
        print(f'[worker] learned {len(embs)} face samples for athlete {r["athlete_id"]}')
    except Exception:  # noqa: BLE001
        traceback.print_exc()
    finally:
        os.path.exists(tmp) and os.unlink(tmp)
    return True


def start(make_tracker) -> bool:
    """make_tracker() builds the worker's own pose tracker (not shared with live requests)."""
    url, key = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_SERVICE_KEY')
    if not url or not key:
        print('[worker] SUPABASE_URL / SUPABASE_SERVICE_KEY not set: athlete-video queue is off')
        return False
    db = Supa(url, key)

    def loop():
        tracker = None
        try:
            n = requeue_old_people(db)
            n and print(f'[worker] re-numbering {n} clip(s) with the new tracker')
        except Exception:  # noqa: BLE001
            traceback.print_exc()
        while True:
            try:
                tracker = tracker or make_tracker()
                busy = lock_one(db, tracker) or process_one(db, tracker) or people_one(db, tracker) or learn_one(db, tracker)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                busy = False
            if not busy:
                time.sleep(POLL_S)

    threading.Thread(target=loop, name='proven-worker', daemon=True).start()
    print('[worker] athlete-video queue is on')
    return True
