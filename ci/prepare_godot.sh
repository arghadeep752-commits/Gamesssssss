#!/bin/bash
# Gets the Godot 4.8 Android editor source, adds Gmcp to it, and takes the engine itself
# (native libraries) from the official release, so the engine does not have to be compiled.
# Usage: ci/prepare_godot.sh <work folder>
set -euo pipefail
REPO=$(cd "$(dirname "$0")/.." && pwd)
WORK=$1
VERSION=4.8-stable
APK_SHA=00ca2ea2ba75153bc5177f1a5fb662eacdc58dfab94981d3b712a285dfe08149
mkdir -p "$WORK"
cd "$WORK"

if [ ! -d godot ]; then
  git -c advice.detachedHead=false clone -q --depth 1 --branch "$VERSION" --filter=blob:none --sparse https://github.com/godotengine/godot.git godot
  git -C godot sparse-checkout set platform/android
fi
cd godot
git apply --check "$REPO/android/godot-4.8.patch"
git apply "$REPO/android/godot-4.8.patch"

EDITOR=platform/android/java/editor/src/main
mkdir -p "$EDITOR/java/org/godotengine/editor/gmcp" "$EDITOR/assets/gmcp_addon" "$EDITOR/assets/licenses"
cp "$REPO"/android/src/*.kt "$EDITOR/java/org/godotengine/editor/gmcp/"
cp -r "$REPO"/android/res/. "$EDITOR/res/"
cp "$REPO"/addon/gmcp/* "$EDITOR/assets/gmcp_addon/"
cp "$REPO"/android/assets/* "$EDITOR/assets/"
cp "$REPO"/android/licenses/* "$EDITOR/assets/licenses/"
cp LICENSE.txt COPYRIGHT.txt "$EDITOR/assets/licenses/" 2>/dev/null || cp LICENSE.txt "$EDITOR/assets/licenses/"
cd ..

if [ ! -f editor.apk ]; then
  curl -fsSL --retry 3 -o editor.apk "https://github.com/godotengine/godot/releases/download/$VERSION/Godot_v${VERSION}_android_editor.apk"
fi
echo "$APK_SHA  editor.apk" | sha256sum -c -
rm -rf native && mkdir native
unzip -q editor.apk 'lib/*/libgodot_android.so' 'lib/*/libc++_shared.so' -d native
ls -R native | head -30
