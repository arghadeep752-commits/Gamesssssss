#!/usr/bin/env bash
# Builds the private line between Windows and the app.
#   build.sh android   -> app/src/main/jniLibs/arm64-v8a/libverdland_link.so
#   build.sh host OUT  -> a copy for tests on this machine
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
if [ "${1:-android}" = host ]; then
  exec cc -O2 -Wall -Wextra -o "$2" "$here/link.c"
fi
: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME}"
out="$here/../app/src/main/jniLibs/arm64-v8a"
mkdir -p "$out"
"$ANDROID_NDK_HOME"/toolchains/llvm/prebuilt/*/bin/aarch64-linux-android28-clang \
  -O2 -Wall -Wextra -s -Wl,-z,max-page-size=16384 -o "$out/libverdland_link.so" "$here/link.c"
ls -l "$out/libverdland_link.so"
