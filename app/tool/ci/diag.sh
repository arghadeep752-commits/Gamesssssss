#!/usr/bin/env bash
# Diagnoses proot + glibc on the Android emulator outside the app (as the
# adb shell user). Needs: $1 = x86_64 APK, docker on the host.
set -uo pipefail
APK="$1"
OUT="${2:-diag}"
mkdir -p "$OUT" work
log() { echo "== $*" | tee -a "$OUT/diag.txt"; }
run() { log "\$ $1"; adb shell "$1" 2>&1 | tee -a "$OUT/diag.txt"; echo "   (exit ${PIPESTATUS[0]})" | tee -a "$OUT/diag.txt"; }

adb wait-for-device
run "uname -a; getprop ro.build.version.release; getprop ro.product.cpu.abilist"
run "grep -m1 'model name' /proc/cpuinfo; grep -m1 flags /proc/cpuinfo"

unzip -o -q "$APK" 'lib/x86_64/*' -d work/apk
ls -la work/apk/lib/x86_64 | tee -a "$OUT/diag.txt"

for img in debian:trixie debian:bookworm alpine:3.20; do
  name="${img//[:.]/_}"
  docker pull -q "$img" > /dev/null
  cid=$(docker create "$img")
  docker export "$cid" -o "work/$name.tar"
  docker rm "$cid" > /dev/null
done

adb shell "rm -rf /data/local/tmp/t; mkdir -p /data/local/tmp/t/tmp"
adb push work/apk/lib/x86_64/. /data/local/tmp/t/ > /dev/null
adb shell "chmod 755 /data/local/tmp/t/*.so"
for name in debian_trixie debian_bookworm alpine_3_20; do
  adb push "work/$name.tar" "/data/local/tmp/t/$name.tar" > /dev/null
  run "cd /data/local/tmp/t && mkdir -p $name && tar -xf $name.tar -C $name 2>&1 | tail -n 3; ls $name | head -n 30 | tr '\n' ' '"
done

T=/data/local/tmp/t
ENV="cd $T && PROOT_TMP_DIR=$T/tmp PROOT_LOADER=$T/libproot-loader.so PROOT_LOADER_32=$T/libproot-loader32.so LD_LIBRARY_PATH=$T"

log "glibc without proot (trixie loader called directly)"
run "cd $T/debian_trixie && ./usr/lib/x86_64-linux-gnu/ld-linux-x86-64.so.2 --library-path ./usr/lib/x86_64-linux-gnu ./usr/bin/echo native-trixie-ok"
run "cd $T/debian_bookworm && ./lib/x86_64-linux-gnu/ld-linux-x86-64.so.2 --library-path ./lib/x86_64-linux-gnu ./bin/echo native-bookworm-ok"

for name in alpine_3_20 debian_bookworm debian_trixie; do
  for mode in seccomp noseccomp; do
    extra=""; [ "$mode" = noseccomp ] && extra="PROOT_NO_SECCOMP=1"
    run "$ENV $extra ./libproot.so -0 -r $T/$name /bin/sh -c 'echo PROOT-OK $name $mode; uname -m' "
  done
done

log "verbose run of the failing case"
run "$ENV ./libproot.so -v 2 -0 -r $T/debian_trixie /bin/echo hello 2>&1 | tail -n 60"
run "$ENV PROOT_NO_SECCOMP=1 ./libproot.so --link2symlink --sysvipc -L -0 -r $T/debian_trixie -b /dev -b /proc -b /sys /usr/bin/env -i PATH=/usr/bin:/bin /bin/bash -c 'echo FULL-OPTIONS-OK; cat /etc/debian_version'"
run "$ENV ./libproot.so --link2symlink --sysvipc -L -0 -r $T/debian_trixie -b /dev -b /proc -b /sys /usr/bin/env -i PATH=/usr/bin:/bin /bin/bash -c 'echo FULL-OPTIONS-SECCOMP-OK'"
log "done"
