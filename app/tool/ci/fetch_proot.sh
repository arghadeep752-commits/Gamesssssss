#!/usr/bin/env bash
# Downloads proot and libtalloc from the Termux package repository and puts
# them in android_overlay/jniLibs/<abi>/ as lib*.so files, so Android extracts
# them to the app's nativeLibraryDir where they may be executed.
#   libproot.so          proot itself (NEEDED libtalloc.so after patchelf)
#   libproot-loader.so   proot's loader (PROOT_LOADER)
#   libproot-loader32.so 32-bit loader (PROOT_LOADER_32), when present
#   libtalloc.so         talloc, renamed from libtalloc.so.2
#   libandroid-shmem.so  System V shared memory on Android (proot needs it)
set -euo pipefail

OUT="${1:-android_overlay/jniLibs}"
REPO="https://packages.termux.dev/apt/termux-main"

for pair in "aarch64:arm64-v8a" "x86_64:x86_64"; do
  tarch="${pair%%:*}"
  abi="${pair##*:}"
  work="$(mktemp -d)"
  curl -fsSL --retry 5 "$REPO/dists/stable/main/binary-$tarch/Packages" -o "$work/Packages"
  for pkg in proot libtalloc libandroid-shmem; do
    file="$(awk -v p="$pkg" '$1=="Package:"{cur=$2} $1=="Filename:" && cur==p {print $2; exit}' "$work/Packages")"
    version="$(awk -v p="$pkg" '$1=="Package:"{cur=$2} $1=="Version:" && cur==p {print $2; exit}' "$work/Packages")"
    if [ -z "$file" ]; then echo "package $pkg not found for $tarch" >&2; exit 1; fi
    echo "$tarch: $pkg $version ($file)"
    curl -fsSL --retry 5 "$REPO/$file" -o "$work/$pkg.deb"
    dpkg-deb -x "$work/$pkg.deb" "$work/root"
  done

  usr="$work/root/data/data/com.termux/files/usr"
  mkdir -p "$OUT/$abi"
  cp -L "$usr/bin/proot" "$OUT/$abi/libproot.so"
  cp -L "$usr/libexec/proot/loader" "$OUT/$abi/libproot-loader.so"
  if [ -f "$usr/libexec/proot/loader32" ]; then
    cp -L "$usr/libexec/proot/loader32" "$OUT/$abi/libproot-loader32.so"
  fi
  cp -L "$usr/lib/libtalloc.so.2" "$OUT/$abi/libtalloc.so"
  cp -L "$usr/lib/libandroid-shmem.so" "$OUT/$abi/libandroid-shmem.so"

  patchelf --set-soname libtalloc.so "$OUT/$abi/libtalloc.so"
  patchelf --replace-needed libtalloc.so.2 libtalloc.so "$OUT/$abi/libproot.so"
  patchelf --remove-rpath "$OUT/$abi/libproot.so" || true
  patchelf --remove-rpath "$OUT/$abi/libandroid-shmem.so" || true
  # Everything proot needs must be in this folder or part of Android itself.
  for lib in $(readelf -d "$OUT/$abi/libproot.so" "$OUT/$abi/libandroid-shmem.so" "$OUT/$abi/libtalloc.so" | awk -F'[][]' '/NEEDED/{print $2}' | sort -u); do
    case "$lib" in
      libc.so|libdl.so|libm.so|liblog.so|libandroid.so) ;;
      *) [ -f "$OUT/$abi/$lib" ] || { echo "missing dependency $lib for $abi" >&2; exit 1; } ;;
    esac
  done
  chmod 0755 "$OUT/$abi"/*.so

  echo "--- $abi"
  ls -la "$OUT/$abi"
  readelf -d "$OUT/$abi/libproot.so" | grep -E 'NEEDED|RUNPATH|RPATH' || true
  file "$OUT/$abi"/*.so || true
  rm -rf "$work"
done
