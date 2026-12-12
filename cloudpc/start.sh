#!/usr/bin/env bash
# Starts the Cloud PC portal on port 8080 (runs each time the codespace
# starts). A small supervisor restarts the portal if it ever stops.
set -u
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUN=/tmp/cloudpc
mkdir -p "$RUN"
touch "$RUN/console.log"

if [ -f "$RUN/supervisor.pid" ] && kill -0 "$(cat "$RUN/supervisor.pid")" 2>/dev/null; then
  echo "Cloud PC portal is already running."
  exit 0
fi

nohup setsid bash -c '
  echo $$ > /tmp/cloudpc/supervisor.pid
  while true; do
    python3 -u "$0/portal.py" >> /tmp/cloudpc/portal.log 2>&1
    echo "$(date +%H:%M:%S)  The Cloud PC portal stopped (code $?); starting it again." >> /tmp/cloudpc/console.log
    sleep 2
  done
' "$DIR" > /dev/null 2>&1 < /dev/null &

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
