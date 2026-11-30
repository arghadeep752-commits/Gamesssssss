#!/usr/bin/env bash
# Assemble the Android runtime folder that ships inside the APK (as runtime.zip).
#
# Usage: build_runtime.sh <assetripper-dir> <debian-sysroot> <out-dir> <logs-dir> [<il2cppdumper-dir>]
#
# Layout produced (the app extracts it to <app files>/runtime and runs it with
# that folder as the working directory):
#   AssetRipper.GUI.Free      NativeAOT binary, PT_INTERP rewritten to the
#                             relative path lib/ld-linux-aarch64.so.1
#   libcapstone.so            used by AssetRipper for IL2CPP games
#   lib/                      glibc + libgcc + OpenSSL from Debian bookworm,
#                             syscall-patched for Android's seccomp filter
#   lib/libsigsys_guard.so    LD_PRELOAD safety net (see sigsys_guard.c)
#   il2cppdumper/             Il2CppDumper (MIT), NativeAOT build made by the CI "dumper"
#                             job: method address maps (dump.cs, script.json, il2cpp.h,
#                             DummyDll) for IL2CPP games. Same interpreter/syscall patches.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
AR="$1"
SYS="$2"
OUT="$3"
LOGS="$4"
DUMPER="${5:-}"

rm -rf "$OUT"
mkdir -p "$OUT/lib" "$LOGS"

cp "$AR/AssetRipper.GUI.Free" "$OUT/AssetRipper.GUI.Free"
cp "$AR/libcapstone.so" "$OUT/libcapstone.so"
if [ -f "$AR/compile_time.txt" ]; then
  cp "$AR/compile_time.txt" "$OUT/assetripper_build.txt"
fi

copy_lib() { # <name> <required 1|0>
  local name="$1" required="$2" src
  src="$(find "$SYS" -name "$name" \( -type f -o -type l \) -print -quit)"
  if [ -z "$src" ]; then
    if [ "$required" = 1 ]; then
      echo "missing required library $name" >&2
      exit 1
    fi
    echo "optional library $name not found, skipping"
    return 0
  fi
  cp -L "$src" "$OUT/lib/$name"
  echo "lib/$name <- ${src#"$SYS"}"
}

for l in ld-linux-aarch64.so.1 libc.so.6 libm.so.6 libgcc_s.so.1 libssl.so.3 libcrypto.so.3; do
  copy_lib "$l" 1
done
for l in libpthread.so.0 libdl.so.2 librt.so.1 libresolv.so.2 libutil.so.1 libanl.so.1 \
         libnss_files.so.2 libnss_dns.so.2; do
  copy_lib "$l" 0
done

EXES=("$OUT/AssetRipper.GUI.Free")
if [ -n "$DUMPER" ]; then
  echo "== Adding Il2CppDumper"
  mkdir -p "$OUT/il2cppdumper"
  cp "$DUMPER/Il2CppDumper" "$OUT/il2cppdumper/Il2CppDumper"
  cp "$DUMPER/config.json" "$OUT/il2cppdumper/config.json"
  cp "$DUMPER/LICENSE.txt" "$OUT/il2cppdumper/LICENSE.txt"
  cp -r "$DUMPER/scripts" "$OUT/il2cppdumper/scripts"
  EXES+=("$OUT/il2cppdumper/Il2CppDumper")
fi

echo "== Rewriting the ELF interpreter path"
for exe in "${EXES[@]}"; do
  python3 "$here/patch_interp.py" "$exe" lib/ld-linux-aarch64.so.1
  if ! readelf -l "$exe" | grep -q "interpreter: lib/ld-linux-aarch64.so.1"; then
    echo "interpreter patch did not take effect for $exe" >&2
    exit 1
  fi
done

echo "== Patching syscalls that Android's app seccomp filter blocks"
python3 "$here/patch_android_syscalls.py" "$here/android_allowed_arm64.txt" \
  /usr/include/asm-generic/unistd.h \
  "${EXES[@]}" "$OUT/libcapstone.so" "$OUT"/lib/*.so* \
  | tee "$LOGS/syscall-patches.txt"
# set_robust_list (99) is made by glibc at startup; get_mempolicy (236) by the .NET GC.
grep -q "(99) @" "$LOGS/syscall-patches.txt" || { echo "expected glibc patches missing" >&2; exit 1; }
grep -q "=236) @" "$LOGS/syscall-patches.txt" || { echo "expected .NET GC patch missing" >&2; exit 1; }

echo "== Building the SIGSYS guard"
gcc -O2 -fPIC -shared -nostdlib -ffreestanding -fno-stack-protector -fno-builtin \
  -fno-tree-loop-distribute-patterns -Wl,-z,defs -Wl,-soname,libsigsys_guard.so \
  -o "$OUT/lib/libsigsys_guard.so" "$here/sigsys_guard.c"
if readelf -d "$OUT/lib/libsigsys_guard.so" | grep -q NEEDED; then
  echo "libsigsys_guard.so must not depend on any library" >&2
  exit 1
fi

chmod 755 "${EXES[@]}" "$OUT/libcapstone.so" "$OUT"/lib/*

for f in "${EXES[@]}" "$OUT/libcapstone.so" "$OUT"/lib/*; do
  readelf -h "$f" | grep -q "AArch64" || { echo "$f is not AArch64" >&2; exit 1; }
done

ls -la "$OUT" "$OUT/lib" | tee "$LOGS/runtime-files.txt"
if [ -d "$OUT/il2cppdumper" ]; then
  ls -la "$OUT/il2cppdumper" "$OUT/il2cppdumper/scripts" | tee -a "$LOGS/runtime-files.txt"
fi
