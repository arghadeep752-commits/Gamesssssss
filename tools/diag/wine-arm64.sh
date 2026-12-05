#!/usr/bin/env bash
# Finds a Wine build that runs under Box64 in the arm64 Cloud PC system.
# Runs on an ARM64 GitHub runner with Docker. Output: wine-diag/report.txt
set -uo pipefail
OUT=wine-diag
mkdir -p "$OUT"
log() { echo "$*" | tee -a "$OUT/report.txt"; }

log "runner page size: $(getconf PAGESIZE)  kernel: $(uname -r)"
# Newest arm64 archive straight from the API (release downloads can be cached for minutes).
file=$(gh api "repos/$REPO/releases/tags/cloud-pc-system-v1" --jq '[.assets[] | select(.name | test("^cloudpc-system-arm64-[0-9a-f]+\\.tar\\.zst$"))] | sort_by(.created_at) | last | .name')
log "system archive: $file"
curl -fsSL "https://github.com/arghadeep752-commits/Gamesssssss/releases/download/cloud-pc-system-v1/$file" -o sys.tar.zst
zstd -dc sys.tar.zst | docker import - cloudpc:arm64 > /dev/null
dx() { docker exec -e DISPLAY=:1 pc bash -c "$1"; }

try() { # version variant: fresh PC container, same settings as cloudpc-windows
  local ver="$1" variant="$2"
  local u="https://github.com/Kron4ek/Wine-Builds/releases/download/$ver/wine-$ver-$variant.tar.xz"
  if ! curl -fsIL "$u" > /dev/null; then log "-- $ver $variant: not published"; return; fi
  docker rm -f pc > /dev/null 2>&1
  docker run -d --name pc --network host -e CPC_WIDTH=1280 -e CPC_HEIGHT=720 cloudpc:arm64 /opt/cloudpc/bin/start-desktop > /dev/null
  docker cp system/rootfs/opt/cloudpc/bin/cloudpc-windows pc:/opt/cloudpc/bin/cloudpc-windows
  sleep 15
  local start=$SECONDS
  dx "export CPC_WINE_URL='$u'; timeout 900 /opt/cloudpc/bin/cloudpc-windows --install --yes > /tmp/install.log 2>&1; echo \$? > /tmp/install.code"
  local code; code=$(dx 'cat /tmp/install.code')
  log "-- $ver $variant: install+wineboot exit $code in $((SECONDS - start)) s"
  dx 'tail -n 3 /tmp/install.log; tail -n 5 /tmp/cloudpc/wineboot.log' 2>&1 | sed 's/^/     /' | tee -a "$OUT/report.txt"
  dx "setsid /opt/cloudpc/bin/cloudpc-windows --run notepad > /tmp/np.log 2>&1 < /dev/null &"
  local ok=no t=$SECONDS
  for _ in $(seq 1 60); do
    if dx "xdotool search --onlyvisible --name Notepad > /dev/null 2>&1"; then ok=yes; break; fi
    sleep 3
  done
  log "     64-bit notepad window: $ok ($((SECONDS - t)) s)"
  if [ "$variant" = amd64-wow64 ]; then
    dx "setsid /opt/cloudpc/bin/cloudpc-windows --run 'C:\\windows\\syswow64\\winver.exe' > /tmp/wv.log 2>&1 < /dev/null &"
    ok=no; t=$SECONDS
    for _ in $(seq 1 40); do
      if dx "xdotool search --onlyvisible --name 'About Wine' > /dev/null 2>&1"; then ok=yes; break; fi
      sleep 3
    done
    log "     32-bit winver window: $ok ($((SECONDS - t)) s)"
    [ "$ok" = yes ] || dx 'tail -n 4 /tmp/wv.log' 2>&1 | sed 's/^/     /' | tee -a "$OUT/report.txt"
  fi
}

docker run -d --name pc --network host cloudpc:arm64 sleep 5 > /dev/null
log "box64: $(docker exec pc box64 --version 2>&1 | head -n 1)"

latest=$(curl -fsSL https://api.github.com/repos/Kron4ek/Wine-Builds/releases/latest | python3 -c 'import sys, json; print(json.load(sys.stdin)["tag_name"])' 2>/dev/null || echo 11.23)
log "latest Wine build: $latest"
try 10.0 amd64
try 10.0 amd64-wow64
try "$latest" amd64-wow64
log "done"
