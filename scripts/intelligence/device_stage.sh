#!/bin/bash
# Disposable staging build. No database secret is passed to the web build.
set -euo pipefail
cd "$(dirname "$0")/../.."
ref=${PROVEN_STAGING_REF:?isolated staging reference required}
[[ $ref =~ ^[a-z0-9]{20}$ && $ref != utocnrcyjyxugsszsyal ]] || exit 1
[[ ${PROVEN_PUBLIC_KEY:-} == sb_publishable_* ]] || exit 1
file=/etc/proven-backup/staging-dsn
[[ -f $file && ! -L $file && $(stat -c '%u:%a' "$file") == 0:600 ]] || exit 1
models=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/root/.cache/rtmlib"}}{{.Name}}{{end}}{{end}}' proven-lab)
test -n "$models"
web=$(mktemp -d)
trap 'python3 -c "import shutil,sys;shutil.rmtree(sys.argv[1])" "$web"' EXIT
(cd frontend && VITE_SUPABASE_URL="https://$ref.supabase.co" VITE_SUPABASE_KEY="$PROVEN_PUBLIC_KEY" \
  VITE_POSE_BACKEND_URL='' ./node_modules/.bin/vite build --outDir "$web")
if grep -rqF 'utocnrcyjyxugsszsyal' "$web"; then echo 'Production reference detected' >&2; exit 1; fi
grep -rqF "$ref.supabase.co" "$web"
docker run --rm --name aiq-device-review -p 127.0.0.1:8317:8000 --log-driver none \
  -v "$models:/root/.cache/rtmlib:ro" -v "$web:/app/frontend/dist:ro" \
  -v "$file:/run/staging-dsn:ro" -v /etc/proven-backup/root.crt:/run/root.crt:ro \
  -e PROVEN_COACH_PREVIEW=1 -e PROVEN_STAGING_REF -e PROVEN_PUBLIC_KEY \
  -e PGSSLROOTCERT=/run/root.crt -e SUPABASE_URL= -e SUPABASE_SERVICE_KEY= \
  aiq-proven-review:candidate sh -ec '
    export PROVEN_READ_DSN="$(cat /run/staging-dsn)"
    python -c "from intelligence.api import staging_project; staging_project()"
    exec uvicorn server:app --host 0.0.0.0 --port 8000 --no-access-log'
