#!/bin/bash
# One physical Android device and a dedicated staging origin only.
set -euo pipefail
ref=${PROVEN_STAGING_REF:?Isolated Supabase staging project required}
[[ $ref =~ ^[a-z0-9]{20}$ && $ref != utocnrcyjyxugsszsyal ]] || exit 1
python3 - "$ref" <<'PY'
import sys,urllib.request as http,urllib.parse as url,re
origin='http://127.0.0.1:8317'
def read(path):
    if not path.startswith(origin+'/'):
        raise SystemExit('off-origin asset')
    class LocalOnly(http.HTTPRedirectHandler):
        def redirect_request(self,*args):
            raise ValueError('unexpected redirect')
    return http.build_opener(http.ProxyHandler({}),LocalOnly()).open(path,timeout=5).read().decode()
if read(origin+'/api/proven/v1/staging-project').strip() != '"'+sys.argv[1]+'"':
    raise SystemExit('staging identity mismatch')
app=origin+'/athlete/'
page=read(app)
bundle=''.join(read(url.urljoin(app,p)) for p in re.findall(r'<(?:script|link)[^>]+(?:src|href)="([^"]+\.js)"',page))
if 'utocnrcyjyxugsszsyal' in bundle or sys.argv[1]+'.supabase.co' not in bundle:
    raise SystemExit('client project mismatch')
PY
test "$(adb devices | awk 'NR>1 && NF {print $2}')" = device
test "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" != 1
adb reverse --no-rebind tcp:8317 tcp:8317
trap 'adb reverse --remove tcp:8317' EXIT
adb shell am start -a android.intent.action.VIEW -d http://localhost:8317/athlete/ >/dev/null
read -r -p 'Press Enter after signing out of the staging app to close USB forwarding.'
