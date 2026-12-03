import shutil
import subprocess

import pytest

from proven_recording import normalize, pick_fps


def test_pick_fps_trusts_camera_when_recording_agrees():
    assert pick_fps(59.4, 60) == 60


def test_pick_fps_uses_what_was_recorded_when_camera_overstates():
    # asked for 240, the camera delivered ~120
    assert pick_fps(119.2, 240) == 120


def test_pick_fps_without_camera_rate():
    assert pick_fps(29.9, None) == 30
    assert pick_fps(None, None) == 30


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="needs ffmpeg")
def test_webm_becomes_constant_rate_mp4(tmp_path):
    src, dst = tmp_path / "rec.webm", tmp_path / "out.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x180:rate=60", "-t", "1",
                    "-c:v", "libvpx-vp9", "-b:v", "500k", str(src)], check=True)
    info = normalize(str(src), str(dst), 60)
    assert info["fps"] == 60
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=avg_frame_rate,nb_frames",
                        "-of", "csv=p=0", str(dst)], capture_output=True, text=True).stdout.strip()
    assert r == "60/1,60"
