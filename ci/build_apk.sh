#!/bin/bash
# Usage: ci/build_apk.sh <work folder> <output.apk> <abi> [<abi>...]
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(cd "$1" && pwd); OUT=$2; shift 2
JAVA=$WORK/godot/platform/android/java
rm -rf "$JAVA/lib/libs/tools" "$JAVA/editor/build/outputs"
for ABI in "$@"; do
  mkdir -p "$JAVA/lib/libs/tools/release/$ABI"
  cp "$WORK/native/lib/$ABI/"*.so "$JAVA/lib/libs/tools/release/$ABI/"
done
export GODOT_ANDROID_SIGN_KEYSTORE=$REPO/ci/gmcp.keystore GODOT_ANDROID_KEYSTORE_ALIAS=gmcp GODOT_ANDROID_SIGN_PASSWORD=gmcp-app
cd "$JAVA"
chmod +x gradlew
./gradlew --no-daemon --console=plain :editor:assembleAndroidRelease \
  -x lintVitalAndroidRelease -x lintVitalAnalyzeAndroidRelease -x lintVitalReportAndroidRelease \
  -x :lib:compileGodotNativeLibsEditorReleaseArm64
find editor/build/outputs/apk -name '*.apk'
cp "$(find editor/build/outputs/apk/android/release -name '*.apk' | head -1)" "$OUT"
