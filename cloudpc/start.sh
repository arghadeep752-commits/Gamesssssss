#!/usr/bin/env bash
# Starts the Cloud PC portal on port 8080 (runs each time the codespace
# starts). A small supervisor restarts the portal if it ever stops.
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN=/tmp/cloudpc
mkdir -p "$RUN"
touch "$RUN/console.log"

PID="$(cat "$RUN/supervisor.pid" 2>/dev/null || true)"
if [ -n "$PID" ] && kill -0 "$PID" 2>/dev/null && grep -q "supervisor.pid" "/proc/$PID/cmdline" 2>/dev/null; then
  echo "Cloud PC portal is already running."
  exit 0
fi

# Use the newest portal and phone page from GitHub, so fixes reach this PC
# without making a new codespace. This copy is the fallback.
APP_DIR="$DIR"
if [ "${CLOUDPC_NO_UPDATE:-0}" != "1" ]; then
  if timeout 60 python3 - "$RUN/live" <<'PY' >> "$RUN/update.log" 2>&1
import io, os, shutil, sys, tarfile, urllib.request
dest = sys.argv[1]
url = os.environ.get("CLOUDPC_UPDATE_URL",
    "https://codeload.github.com/arghadeep752-commits/Gamesssssss/tar.gz/refs/heads/cloud-pc-windows")
data = urllib.request.urlopen(url, timeout=30).read()
tmp = dest + ".new"
shutil.rmtree(tmp, ignore_errors=True)
os.makedirs(tmp)
with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as t:
    for m in t.getmembers():
        parts = m.name.split("/", 1)
        if len(parts) < 2 or not parts[1].startswith("cloudpc/") or not (m.isfile() or m.isdir()):
            continue
        rel = parts[1][len("cloudpc/"):]
        if not rel or ".." in rel.split("/"):
            continue
        target = os.path.join(tmp, rel)
        if m.isdir():
            os.makedirs(target, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with t.extractfile(m) as src, open(target, "wb") as out:
            shutil.copyfileobj(src, out)
compile(open(os.path.join(tmp, "portal.py")).read(), "portal.py", "exec")
assert os.path.isfile(os.path.join(tmp, "web", "index.html"))
shutil.rmtree(dest, ignore_errors=True)
os.rename(tmp, dest)
print("updated from", url)
PY
  then
    APP_DIR="$RUN/live"
  fi
fi

nohup setsid bash -c '
  echo $$ > /tmp/cloudpc/supervisor.pid
  while true; do
    python3 -u "$0/portal.py" >> /tmp/cloudpc/portal.log 2>&1
    echo "$(date +%H:%M:%S)  The Cloud PC portal stopped (code $?); starting it again." >> /tmp/cloudpc/console.log
    sleep 2
  done
' "$APP_DIR" > /dev/null 2>&1 < /dev/null &

for _ in $(seq 1 20); do
  if python3 - <<'PY' 2>/dev/null
import socket, sys
s = socket.socket()
s.settimeout(0.5)
sys.exit(0 if s.connect_ex(("127.0.0.1", 8080)) == 0 else 1)
PY
  then
    echo "Cloud PC portal is running on port 8080."
    exit 0
  fi
  sleep 0.5
done
echo "Cloud PC portal is starting (see /tmp/cloudpc/portal.log)."
