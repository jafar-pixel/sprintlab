#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
base=$(docker inspect -f '{{.Image}}' proven-lab)
candidate=aiq-proven-review:candidate
models=$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/root/.cache/rtmlib"}}{{.Name}}{{end}}{{end}}' proven-lab)
test -n "$models"
# Send only reviewed paths. Do not inherit the running service environment or writable mounts.
tar cf - scripts/intelligence/Stagefile backend/{intelligence,tests,server.py,requirements.txt,pytest.ini} frontend/dist |
  docker build -q --network none -t "$candidate" -f scripts/intelligence/Stagefile -
docker run --rm --network none "$candidate" python -m pytest -q --disable-warnings -p no:cacheprovider
smoke() {
  id=$(docker run --rm -d --network none -v "$models:/root/.cache/rtmlib:ro" -e PROVEN_COACH_PREVIEW="$2" "$1")
  trap 'docker stop "$id" >/dev/null' EXIT
  docker exec -i "$id" python - "$2" <<'PY'
import sys,time,httpx
for _ in range(60):
    try:
        if httpx.get('http://127.0.0.1:8000/health').json()['status']=='ok':
            break
    except httpx.ConnectError:
        time.sleep(1)
else:
    raise RuntimeError('offline startup failed')
assert httpx.get('http://127.0.0.1:8000/').status_code==200
paths=httpx.get('http://127.0.0.1:8000/openapi.json').json()['paths']
assert '/infer/video' in paths
assert any('preview' in p and 'goals' in p for p in paths)==(sys.argv[1]=='1')
PY
  docker stop "$id" >/dev/null
  trap - EXIT
}
smoke "$candidate" 1
smoke "$base" 0
echo "Isolated candidate and rollback smoke passed"
