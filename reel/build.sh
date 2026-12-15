#!/usr/bin/env bash
# render all shots in parallel, then concat -> silent.mp4
set -euo pipefail
cd "$(dirname "$0")"; export NODE_PATH=/opt/npm-tools/node_modules
WORKERS="${WORKERS:-2}"; rm -rf seg; mkdir -p seg
N=$(grep -c "^S(" web/shots.js); pids=()
for ((w = 0; w < WORKERS; w++)); do ids=""; for ((i = w; i < N; i += WORKERS)); do ids="${ids:+$ids,}$i"; done
  node render.js segments "$ids" > "seg/log$w.txt" 2>&1 & pids+=($!); done
for p in "${pids[@]}"; do wait "$p"; done
[ "$(ls seg/shot_??.mp4 | wc -l)" -eq "$N" ] || { echo "a shot failed, see seg/log*.txt"; exit 1; }
for f in seg/shot_??.mp4; do echo "file '$PWD/$f'"; done > seg/list.txt
ffmpeg -v error -y -f concat -safe 0 -i seg/list.txt -c copy silent.mp4
echo "silent.mp4 done"
