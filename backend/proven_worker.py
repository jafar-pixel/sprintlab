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
def pose_frames(tracker, path: str):
    import cv2
    from proven_track import pick_athlete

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


def start(make_tracker) -> bool:
    """make_tracker() builds the worker's own pose tracker (not shared with live requests)."""
    url, key = os.environ.get('SUPABASE_URL'), os.environ.get('SUPABASE_SERVICE_KEY')
    if not url or not key:
        print('[worker] SUPABASE_URL / SUPABASE_SERVICE_KEY not set: athlete-video queue is off')
        return False
    db = Supa(url, key)

    def loop():
        tracker = None
        while True:
            try:
                tracker = tracker or make_tracker()
                busy = process_one(db, tracker)
            except Exception:  # noqa: BLE001
                traceback.print_exc()
                busy = False
            if not busy:
                time.sleep(POLL_S)

    threading.Thread(target=loop, name='proven-worker', daemon=True).start()
    print('[worker] athlete-video queue is on')
    return True
