# PROVEN Lab (SprintLab fork): screens + pose engine in one container.
# Build:  docker compose up -d --build
# Opens on http://127.0.0.1:3101 (share it with: tailscale serve --bg 3101)

# ---------- 1. build the screens ----------
FROM node:22-slim AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
# Empty backend URL = call the pose engine on the same address.
# Local FFmpeg = video trim/crop works with no internet.
# PROVEN database (Coaches Dashboard). The publishable key is meant to be
# public: what each signed-in coach can read or write is decided by the
# database's row-level security, not by this key.
ENV VITE_POSE_BACKEND_URL= \
    VITE_LOCAL_FFMPEG=1 \
    VITE_SUPABASE_URL=https://utocnrcyjyxugsszsyal.supabase.co \
    VITE_SUPABASE_KEY=sb_publishable_Obz_OwPpxKck0qHeLVefkQ_DXKaeK-J
RUN npx vite build \
 && mkdir -p dist/ffmpeg \
 && cp node_modules/@ffmpeg/core/dist/esm/ffmpeg-core.* dist/ffmpeg/ \
 && mkdir -p dist/mediapipe \
 && cp node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.* dist/mediapipe/

# ---------- 2. pose engine + web server ----------
FROM python:3.12-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ffmpeg libglib2.0-0 libgl1 libxcb1 libsm6 libxext6 libxrender1 \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt onnxruntime
COPY backend/ .
COPY --from=web /app/frontend/dist /app/frontend/dist
ENV FRONTEND_DIR=/app/frontend/dist \
    PYTHONUNBUFFERED=1
EXPOSE 8000
CMD ["uvicorn", "server:app", "--host", "0.0.0.0", "--port", "8000"]
