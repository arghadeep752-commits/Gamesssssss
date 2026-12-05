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
docker run -d --name pc --network host -e CPC_WIDTH=1280 -e CPC_HEIGHT=720 cloudpc:arm64 /opt/cloudpc/bin/start-desktop > /dev/null
sleep 20
dx() { docker exec -e DISPLAY=:1 pc bash -c "$1"; }
log "box64: $(dx 'box64 --version 2>&1 | head -n 1')"

try() { # version variant [extra env]
  local ver="$1" variant="$2" extra="${3:-}"
  local u="https://github.com/Kron4ek/Wine-Builds/releases/download/$ver/wine-$ver-$variant.tar.xz"
  if ! curl -fsIL "$u" > /dev/null; then log "-- $ver $variant: not published"; return; fi
  dx 'pkill -f wine; pkill -f box64; rm -rf /opt/wine /root/.wine /opt/cloudpc/wine-test; true'
  dx "mkdir -p /opt/wine && curl -fsSL '$u' | tar -xJ -C /opt/wine --strip-components=1"
  local bin=/opt/wine/bin/wine
  dx "[ -x /opt/wine/bin/wine64 ]" && bin=/opt/wine/bin/wine64
  local start=$SECONDS
  dx "cd /root && $extra WINEDEBUG=-all BOX64_LOG=0 BOX64_NOBANNER=1 timeout 240 box64 $bin wineboot --init > /tmp/wb.log 2>&1; echo \$? > /tmp/wb.code"
  local code; code=$(dx 'cat /tmp/wb.code')
  dx "cd /root && $extra WINEDEBUG=-all BOX64_LOG=0 BOX64_NOBANNER=1 setsid timeout 120 box64 $bin notepad > /tmp/np.log 2>&1 < /dev/null &"
  local ok=no
  for _ in $(seq 1 40); do
    if dx "xdotool search --onlyvisible --name Notepad > /dev/null 2>&1"; then ok=yes; break; fi
    sleep 3
  done
  log "-- $ver $variant ${extra:+($extra) }: wineboot exit $code in $((SECONDS - start)) s, notepad window: $ok"
  if [ "$ok" != yes ]; then dx 'tail -n 4 /tmp/wb.log /tmp/np.log' 2>&1 | sed 's/^/     /' | tee -a "$OUT/report.txt"; fi
  dx 'pkill -f notepad; pkill -f wineserver; true'
}

latest=$(curl -fsSL https://api.github.com/repos/Kron4ek/Wine-Builds/releases/latest | python3 -c 'import sys, json; print(json.load(sys.stdin)["tag_name"])' 2>/dev/null || echo 11.23)
log "latest Wine build: $latest"
try 10.0 amd64
try "$latest" amd64
try "$latest" amd64-wow64
try 10.0 amd64-wow64
log "done"
