import cv2
import time
import json
import numpy as np
from collections import deque
from fastapi import FastAPI, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
import tempfile, os

from rtmlib import PoseTracker, Wholebody3d

app = FastAPI()
if os.getenv("PROVEN_COACH_PREVIEW") == "1":
    from intelligence.api import router
    app.include_router(router)
print('Hello')
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialise tracker once at startup
tracker = PoseTracker(
    Wholebody3d,
    det_frequency=7,
    tracking=False,
    backend="onnxruntime",
    device="cpu",
)

# Warmup
blank = np.zeros((64, 64, 3), dtype=np.uint8)
tracker(blank)
print("✅ Wholebody3d ready")

# PROVEN: athlete-video queue (phones upload, this server analyses). Off unless
# SUPABASE_URL and SUPABASE_SERVICE_KEY are set. Uses its own tracker.
try:
    import proven_worker
    proven_worker.start(lambda: PoseTracker(Wholebody3d, det_frequency=7, tracking=False, backend="onnxruntime", device="cpu"))
except Exception as e:  # noqa: BLE001
    print(f"[worker] not started: {e}")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/infer/video")
async def infer_video(file: UploadFile = File(...)):
    suffix = os.path.splitext(file.filename or "video.mp4")[1] or ".mp4"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await file.read())
        tmp_path = tmp.name

    def stream():
        try:
            cap = cv2.VideoCapture(tmp_path)

            fps          = cap.get(cv2.CAP_PROP_FPS)
            width        = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            height       = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))

            if fps <= 0:
                fps = 30.0

            frames_data = []
            all_persons = []
            frame_idx   = 0
            start_time  = time.time()
            fps_window  = deque(maxlen=30)

            while cap.isOpened():
                success, frame = cap.read()
                if not success:
                    break

                frame_start = time.time()

                # Wholebody3d returns: keypoints_3d, scores, keypoints_simcc, keypoints_2d
                keypoints_3d, scores, _simcc, keypoints_2d = tracker(frame)

                # Wire format per frame:
                # 2D section: [x0,y0,s0,  x1,y1,s1,  ...] for all N keypoints
                # 3D section: [x0,y0,z0,  x1,y1,z1,  ...] for all N keypoints
                # Packed as a single flat list: 2D first, then 3D.
                # Frontend splits at index N*3 to recover both.
                # PROVEN: keep every detected person; the athlete is chosen after
                # the whole clip is seen (see proven_track.pick_athlete).
                persons = []
                for pi in range(min(len(keypoints_2d), len(keypoints_3d), len(scores))):
                    persons.append((np.asarray(keypoints_2d[pi]), np.asarray(scores[pi]), np.asarray(keypoints_3d[pi])))
                all_persons.append(persons)

                frame_time = time.time() - frame_start
                fps_window.append(frame_time)
                elapsed = time.time() - start_time

                avg_frame_time = sum(fps_window) / len(fps_window)
                real_fps       = 1.0 / avg_frame_time if avg_frame_time > 0 else 0
                remaining      = total_frames - frame_idx - 1
                eta            = remaining / real_fps if real_fps > 0 else 0
                pct            = round((frame_idx + 1) / total_frames * 100, 1) if total_frames > 0 else 0

                yield f"data: {json.dumps({'type': 'progress', 'frame': frame_idx, 'total': total_frames - 1, 'pct': pct, 'fps': round(real_fps, 2), 'elapsed': round(elapsed, 1), 'eta': round(eta, 1)})}\n\n"

                frame_idx += 1

            cap.release()

            # PROVEN: follow the athlete (the person who travels the lane).
            from proven_track import pick_athlete
            n_kpts = 133  # Wholebody3d keypoint count
            choice = pick_athlete([[(kp, sc) for kp, sc, _ in ps] for ps in all_persons], width, fps)
            for persons, pi in zip(all_persons, choice):
                if pi is None:
                    frames_data.append([0.0] * (n_kpts * 3 + n_kpts * 3))
                    continue
                kp2, sc, kp3 = persons[pi]
                n_kpts = len(sc)
                flat2d = []
                for (x, y), sv in zip(kp2, sc):
                    flat2d.extend([float(x), float(y), float(sv)])
                flat3d = []
                for (x, y, z) in kp3:
                    flat3d.extend([float(x), float(y), float(z)])
                frames_data.append(flat2d + flat3d)

            # PROVEN: Sports2D angle engine on the keypoints just tracked
            # (no second pose run). Optional: the result still goes out if it fails.
            s2d = None
            try:
                from proven_sports2d import sports2d_angles
                yield f"data: {json.dumps({'type': 'progress', 'frame': frame_idx - 1, 'total': total_frames - 1, 'pct': 100, 'fps': 0, 'elapsed': round(time.time() - start_time, 1), 'eta': 0, 'stage': 'sports2d'})}\n\n"
                s2d = sports2d_angles(tmp_path, frames_data, n_kpts, fps)
            except Exception as e:  # noqa: BLE001
                print(f"Sports2D angles skipped: {e}")

            # PROVEN: jump engine (Kinemotion algorithms) on the same keypoints.
            jumps = None
            try:
                from proven_jumps import jump_analysis
                jumps = jump_analysis(frames_data, n_kpts, fps, height, width)
            except Exception as e:  # noqa: BLE001
                jumps = {'source': 'Kinemotion', 'error': str(e)}

            yield f"data: {json.dumps({'type': 'result', 'fps': fps, 'frame_width': width, 'frame_height': height, 'total_frames': len(frames_data), 'n_kpts': n_kpts, 'frames': frames_data, 'sports2d': s2d, 'jumps': jumps})}\n\n"

        finally:
            os.unlink(tmp_path)

    return StreamingResponse(stream(), media_type="text/event-stream")


# ---------------------------------------------------------------------------

# PROVEN: ground contacts in one gate camera's clip (steps per split).
@app.post("/proven/gatesteps")
async def proven_gatesteps(file: UploadFile = File(...)):
    from fastapi.responses import JSONResponse
    from proven_gatesteps import analyze_clip

    suffix = os.path.splitext(file.filename or "")[1] or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await file.read())
        path = tmp.name
    try:
        return analyze_clip(path)
    except Exception as e:  # noqa: BLE001
        return JSONResponse({"error": str(e)}, status_code=422)
    finally:
        os.unlink(path)


# PROVEN: camera recordings → constant-frame-rate MP4 the timing can trust.
@app.post("/proven/normalize")
async def proven_normalize(file: UploadFile = File(...), camera_fps: float | None = None):
    from fastapi.responses import FileResponse, JSONResponse
    from starlette.background import BackgroundTask
    from proven_recording import normalize

    suffix = os.path.splitext(file.filename or "")[1] or ".webm"
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(await file.read())
        src = tmp.name
    dst = src + ".proven.mp4"
    try:
        info = normalize(src, dst, camera_fps)
    except Exception as e:  # noqa: BLE001
        os.unlink(src)
        return JSONResponse({"error": str(e)}, status_code=422)
    os.unlink(src)
    name = os.path.splitext(file.filename or "recording")[0] + ".mp4"
    return FileResponse(
        dst, media_type="video/mp4", filename=name,
        headers={"X-Proven-Fps": str(info["fps"]), "Access-Control-Expose-Headers": "X-Proven-Fps"},
        background=BackgroundTask(lambda: os.path.exists(dst) and os.unlink(dst)),
    )

# PROVEN: serve the built frontend from this same server, so the whole app
# (screens + pose API) lives at one address. Set FRONTEND_DIR to the Vite
# build output (frontend/dist). API routes above take priority.
# ---------------------------------------------------------------------------
# Review-only public demo assets; never mount private athlete directories here.
from pathlib import Path
from fastapi import HTTPException
from fastapi.responses import HTMLResponse, FileResponse

def bioscan_project():
    root = Path("/opt/proven-bioscan-demo")
    if not (root / "proven-motion-demo.json").is_file():
        raise HTTPException(503, "Bio Scan demo assets not installed")
    return root

@app.get("/proven/bioscan", response_class=HTMLResponse)
def bioscan_page():
    from proven_scan_preview import HTML
    bioscan_project()
    return HTML

@app.get("/proven/bioscan/data")
def bioscan_data():
    from proven_scan_preview import load
    return load(bioscan_project())

@app.get("/proven/bioscan/cameras")
def bioscan_cameras():
    return sorted(p.name for p in (bioscan_project() / "pose").glob("*_pose.mp4"))

@app.get("/proven/bioscan/camera/{name}")
def bioscan_camera(name: str):
    files = {p.name:p for p in (bioscan_project() / "pose").glob("*_pose.mp4")}
    if name not in files:
        raise HTTPException(404)
    return FileResponse(files[name], media_type="video/mp4")

FRONTEND_DIR = os.environ.get("FRONTEND_DIR")

if FRONTEND_DIR and os.path.isdir(FRONTEND_DIR):
    from fastapi.staticfiles import StaticFiles

    @app.middleware("http")
    async def isolation_headers(request, call_next):
        # Same headers the Vite dev server sends; FFmpeg.js needs them.
        response = await call_next(request)
        response.headers["Cross-Origin-Opener-Policy"] = "same-origin"
        response.headers["Cross-Origin-Embedder-Policy"] = "require-corp"
        return response

    app.mount("/", StaticFiles(directory=FRONTEND_DIR, html=True), name="frontend")
    print(f"✅ Serving frontend from {FRONTEND_DIR}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)