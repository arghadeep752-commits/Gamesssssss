#!/usr/bin/env bash
# Builds clock.exe for Windows on ARM64 with Android's compiler (needs ANDROID_NDK_HOME). The result is the same every time.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="$(echo "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME}"/toolchains/llvm/prebuilt/*/bin)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
printf 'LIBRARY kernel32.dll\nEXPORTS\nSleep\nExitProcess\nFileTimeToSystemTime\nSetSystemTime\n' > "$work/kernel32.def"
printf 'LIBRARY ws2_32.dll\nEXPORTS\nWSAStartup\nsocket\nconnect\nsend\nrecv\nclosesocket\n' > "$work/ws2_32.def"
for l in kernel32 ws2_32; do "$bin/llvm-dlltool" -m arm64 -d "$work/$l.def" -l "$work/$l.lib"; done
"$bin/clang" --target=aarch64-pc-windows-msvc -Os -Wall -Wextra -ffreestanding -fno-stack-protector -fasynchronous-unwind-tables -c "$here/clock.c" -o "$work/clock.obj"
"$bin/lld-link" /nologo /machine:arm64 /subsystem:windows,6.2 /entry:start /nodefaultlib /include:entry /include:_load_config_used /Brepro /dynamicbase /nxcompat \
  "/out:${1:-$here/../app/src/main/assets/guest/files/Verdland/setup/clock.exe}" "$work/clock.obj" "$work/kernel32.lib" "$work/ws2_32.lib"
