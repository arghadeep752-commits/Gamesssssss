#!/usr/bin/env bash
# Headless check of the app's 3D viewer on a real level exported by the engine.
# Usage: test_viewer.sh <viewer-kit-dir> <logs-dir>
#   viewer-kit-dir: babylon.js, babylonjs.loaders.min.js (served by the engine) and glb/...
# Loads the level in Chrome (software WebGL), runs the viewer's self-test (renders, walks into
# the level with floor-following and wall stops, flies) and saves screenshots.
set -uo pipefail
KIT="$(realpath "$1")"
LOGS="$(realpath -m "$2")"
mkdir -p "$LOGS"
here="$(cd "$(dirname "$0")" && pwd)"
ASSETS="$here/../app/src/main/assets/viewer"
SCENE="$(find "$KIT/glb" -path '*SceneHierarchyObject*' -name '*.glb' 2>/dev/null | head -n 1)"
if [ -z "$SCENE" ]; then
  echo "no scene GLB in the viewer kit" | tee "$LOGS/viewer-test.txt"
  exit 1
fi
CHROME="$(command -v google-chrome || command -v chromium || command -v chromium-browser)"
python3 "$here/viewer_server.py" 8765 "$ASSETS" "$KIT" "1=$SCENE" &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1
URL="http://127.0.0.1:8765/__ad/viewer.html?src=/__ad/glb/1/level.glb&name=$(basename "$SCENE" .glb)&kind=level"
FLAGS=(--headless=new --no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist
       --window-size=412,860 --hide-scrollbars --disable-extensions --no-first-run)
timeout 180 "$CHROME" "${FLAGS[@]}" --virtual-time-budget=60000 --dump-dom "$URL&selftest=1" 2>/dev/null > "$LOGS/viewer-dom.html"
RESULT="$(grep -o '<pre id="selftest"[^>]*>[^<]*' "$LOGS/viewer-dom.html" | sed 's/<pre id="selftest"[^>]*>//')"
echo "scene: ${SCENE#$KIT/}" | tee "$LOGS/viewer-test.txt"
echo "self-test: $RESULT" | tee -a "$LOGS/viewer-test.txt"
for v in "" "&mode=walk" "&mode=fly"; do
  name="viewer${v//[&=]/_}.png"
  timeout 180 "$CHROME" "${FLAGS[@]}" --virtual-time-budget=45000 --screenshot="$LOGS/$name" "$URL$v" >/dev/null 2>&1
done
python3 - "$RESULT" <<'PY'
import json, sys
try:
    r = json.loads(sys.argv[1])
except Exception:
    sys.exit("viewer self-test produced no result")
ok = r.get("ok") and r.get("walkMode") == "walk" and not r.get("fellThrough") and r.get("meshes", 0) > 0
print("viewer self-test", "PASSED" if ok else "FAILED")
sys.exit(0 if ok else 1)
PY
