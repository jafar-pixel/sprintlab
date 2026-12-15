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
  digest=$(docker exec -i "$id" python - "$2" <<'PY'
import sys,time,httpx,hashlib,re
for _ in range(60):
    try:
        if httpx.get('http://127.0.0.1:8000/health').json()['status']=='ok':
            break
    except httpx.ConnectError:
        time.sleep(1)
else:
    raise RuntimeError('offline startup failed')
digest=hashlib.sha256()
for page in ('/', '/athlete/', '/assessment/'):
    res=httpx.get('http://127.0.0.1:8000'+page)
    assert res.status_code==200 and res.headers['cross-origin-opener-policy']=='same-origin'
    digest.update(res.content)
    scripts=re.findall(r'<script[^>]*src="([^"]+)"',res.text)
    assert scripts
    for path in scripts:
        url=res.url.join(path)
        assert url.host=='127.0.0.1'
        asset=httpx.get(url)
        assert asset.status_code==200
        digest.update(asset.content)
print(digest.hexdigest())
paths=httpx.get('http://127.0.0.1:8000/openapi.json').json()['paths']
assert '/infer/video' in paths
assert any('preview' in p and 'goals' in p for p in paths)==(sys.argv[1]=='1')
if sys.argv[1]=='1':
    uid='00000000-0000-0000-0000-000000000000'
    assert httpx.get(f'http://127.0.0.1:8000/api/proven/v1/athletes/{uid}/goals/{uid}/preview?context=SPR/start').status_code==401
PY
)
  docker stop "$id" >/dev/null
  trap - EXIT
}
smoke "$base" 0
prior=$digest
smoke "$candidate" 1
smoke "$base" 0
test "$prior" = "$digest"
echo "Isolated candidate and rollback smoke passed"
