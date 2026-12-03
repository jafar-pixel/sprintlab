"""Turn a browser camera recording into a clip PROVEN can time.

Chrome's MediaRecorder writes WebM or fragmented MP4 with variable frame
timing and no reliable frame rate (FFmpeg often reports "1k fps"), so every
time measured from it would be wrong. This re-encodes the recording to a
constant-frame-rate H.264 MP4 at the camera's real rate, measured from the
recording's own frame timestamps.
"""

from __future__ import annotations

import json
import subprocess

COMMON = (24, 25, 30, 48, 50, 60, 90, 100, 120, 180, 200, 240)


def measured_fps(path: str) -> tuple[float | None, int]:
    """Average frame rate from the frame timestamps, and the frame count."""
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pts_time,best_effort_timestamp_time",
         "-of", "json", path],
        capture_output=True, text=True, timeout=120,
    )
    frames = json.loads(out.stdout or "{}").get("frames", [])
    ts = []
    for fr in frames:
        t = fr.get("pts_time") or fr.get("best_effort_timestamp_time")
        if t not in (None, "N/A"):
            ts.append(float(t))
    ts.sort()
    if len(ts) < 3 or ts[-1] - ts[0] <= 0:
        return None, len(frames)
    return (len(ts) - 1) / (ts[-1] - ts[0]), len(ts)


def pick_fps(measured: float | None, camera_fps: float | None) -> float:
    """Trust the camera's nominal rate when the recording agrees with it
    (within 12%); otherwise use what was actually recorded, snapped to a
    common rate when close."""
    if camera_fps and measured and abs(measured - camera_fps) / camera_fps <= 0.12:
        return float(camera_fps)
    if measured:
        near = min(COMMON, key=lambda c: abs(c - measured))
        return float(near) if abs(near - measured) / near <= 0.05 else round(measured, 2)
    return float(camera_fps or 30)


def normalize(src: str, dst: str, camera_fps: float | None) -> dict:
    meas, n = measured_fps(src)
    fps = pick_fps(meas, camera_fps)
    cmd = [
        "ffmpeg", "-y", "-v", "error", "-i", src,
        "-vf", f"fps={fps}", "-fps_mode", "cfr",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "17", "-pix_fmt", "yuv420p",
        "-an", "-movflags", "+faststart", dst,
    ]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    if r.returncode != 0:
        raise RuntimeError(r.stderr.strip()[-400:] or "ffmpeg failed")
    return {"fps": fps, "measured_fps": meas, "camera_fps": camera_fps, "frames_in": n}
