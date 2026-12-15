"""Run inside the offline candidate with a read-only, approved test clip at /media/input.mp4."""
import json
import subprocess
import tempfile
from pathlib import Path

from fastapi.testclient import TestClient
from proven_recording import measured_fps
from server import app

source = '/media/input.mp4'
fps, count = measured_fps(source)
assert fps and fps > 0 and count >= 8
with tempfile.TemporaryDirectory() as tmp:
    clip = Path(tmp) / 'sample.mp4'
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-ss', str(count / fps * .4), '-i', source,
                    '-frames:v', '8', '-an', '-map_metadata', '-1', '-vf', 'scale=-2:480',
                    '-c:v', 'libx264', str(clip)], check=True)
    result = TestClient(app).post('/infer/video', files={'file': ('sample.mp4', clip.read_bytes(), 'video/mp4')})
    assert result.status_code == 200
    rows = [json.loads(line[6:]) for line in result.text.splitlines() if line.startswith('data: ')]
    last = rows[-1]
    assert last['type'] == 'result' and len(last['frames']) == last['total_frames'] == 8
    assert all(len(frame) == 6 * last['n_kpts'] for frame in last['frames'])
    print('Real clip, eight-frame transport passed. Nonzero pose present:', any(map(any,last['frames'])))
    from intelligence.pose import knee_angle
    # Existing tracker threshold is for detection, not a validated measurement threshold.
    from proven_track import MIN_SCORE
    from math import acos, degrees, dist, isclose
    observed = 0
    for frame in last['frames']:
        for side, idx in [('left', 11), ('right', 12)]:
            angle = knee_angle(frame, side, last['frame_width'], last['frame_height'], MIN_SCORE)
            if angle is None:
                continue
            # Cross-check with the law of cosines on the same observed image coordinates.
            h, k, a = [frame[j*3:j*3+2] for j in (idx, idx+2, idx+4)]
            u, v, w = dist(h, k), dist(k, a), dist(h, a)
            cosine = (u*u + v*v - w*w) / (2*u*v)
            assert isclose(angle, degrees(acos(max(-1, min(1, cosine)))), abs_tol=1e-6)
            observed += 1
    print('Projected knee geometry checks:', observed, 'unavailable:', 16-observed)
    assert observed > 0, 'no usable observations'
