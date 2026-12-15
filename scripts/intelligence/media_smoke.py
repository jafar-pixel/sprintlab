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
