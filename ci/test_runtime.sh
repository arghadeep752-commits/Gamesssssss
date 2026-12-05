#!/usr/bin/env bash
# Exercise the packaged runtime under an Android-like seccomp filter on an ARM64
# Linux runner, so problems show up in CI instead of on the phone.
#
# Usage: test_runtime.sh <runtime-dir> <seccomp-sim> <allowed.txt> <unpatched-binary> <logs-dir> [<il2cpp-sample-dir>] [<viewer-kit-dir>]
#
#  1. negative control: the original, unpatched binary must die with SIGSYS
#     under the filter (proves the simulator behaves like Android);
#  2. patched runtime without the LD_PRELOAD guard: start the server, load
#     real Unity bundles, export primary content and a Unity project;
#  3. patched runtime with the guard: start and report any syscall the guard
#     had to catch;
#  4. Il2CppDumper (method address map) on a real IL2CPP game, under the filter;
#  5. that IL2CPP game (APK) loaded and exported through the engine;
#  6. the engine on a private Unix socket (what the app uses so other apps on the
#     phone cannot reach it), with no TCP port open.
# <il2cpp-sample-dir> holds libil2cpp.so, global-metadata.dat and the game's .apk.
set -uo pipefail
RT="$(realpath "$1")"
SIM="$(realpath "$2")"
ALLOWED="$(realpath "$3")"
ORIG="$(realpath "$4")"
LOGS="$(realpath -m "$5")"
SAMPLE2="${6:+$(realpath -m "$6")}"
KIT="${7:+$(realpath -m "$7")}"
mkdir -p "$LOGS"
WORK="$(mktemp -d)"
mkdir -p "$WORK/home" "$WORK/tmp" "$WORK/sample"
PORT=47811
FAIL=0
SERVER_PID=""
EXTRA_ENV=()
: > "$LOGS/summary.md"

note() {
  echo "$*"
  echo "$*" >> "$LOGS/summary.md"
}

# Same environment the Android app sets up (see ServerController.java).
server_env() {
  ENVV=(PATH=/usr/bin:/bin HOME="$WORK/home" TMPDIR="$WORK/tmp" LANG=C.UTF-8 LC_ALL=C.UTF-8
        LD_LIBRARY_PATH="$RT/lib" GLIBC_TUNABLES=glibc.pthread.rseq=0
        DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=1 DOTNET_SYSTEM_GLOBALIZATION_PREDEFINED_CULTURES_ONLY=0
        DOTNET_gcServer=0 DOTNET_GCHeapHardLimit=C0000000 DOTNET_EnableDiagnostics=0)
}

start_server() { # <label> <use-guard 0|1>
  local label="$1" guard="$2"
  server_env
  if [ "$guard" = 1 ]; then
    ENVV+=(LD_PRELOAD="$RT/lib/libsigsys_guard.so")
  fi
  ENVV+=("${EXTRA_ENV[@]}")
  rm -rf "$RT/temp"
  (cd "$RT" && exec env -i "${ENVV[@]}" "$SIM" "$ALLOWED" "$RT/AssetRipper.GUI.Free" \
      --port "$PORT" --log-path "$LOGS/assetripper-$label.log") > "$LOGS/console-$label.txt" 2>&1 &
  SERVER_PID=$!
}

wait_ready() { # <label>
  local i code
  for i in $(seq 1 240); do
    if ! kill -0 "$SERVER_PID" 2>/dev/null; then
      wait "$SERVER_PID"
      code=$?
      note "- :x: server exited early with code $code"
      tail -n 60 "$LOGS/console-$1.txt"
      return 1
    fi
    if curl -fsS -o /dev/null --max-time 5 "http://127.0.0.1:$PORT/"; then
      note "- server answered after ~$((i / 2)) s"
      return 0
    fi
    sleep 0.5
  done
  note "- :x: server did not answer within 120 s"
  tail -n 60 "$LOGS/console-$1.txt"
  return 1
}

stop_server() {
  [ -n "$SERVER_PID" ] || return 0
  kill "$SERVER_PID" 2>/dev/null
  for _ in $(seq 1 20); do
    kill -0 "$SERVER_PID" 2>/dev/null || break
    sleep 0.5
  done
  kill -9 "$SERVER_PID" 2>/dev/null
  wait "$SERVER_PID" 2>/dev/null
  SERVER_PID=""
}

file_types() { # <dir> -> "12 png, 3 ogg, ..."
  find "$1" -type f 2>/dev/null | sed -n 's/.*\.\([A-Za-z0-9]*\)$/\1/p' | tr 'A-Z' 'a-z' | sort | uniq -c \
    | sort -rn | head -n 8 | awk '{printf "%s%s %s", (NR>1?", ":""), $1, $2}'
}

functional() { # <label>
  local label="$1" base="http://127.0.0.1:$PORT" code n1 n2
  if ! curl -fsS "$base/Commands" -o "$LOGS/commands-$label.html"; then
    note "- :x: GET /Commands failed"
    return 1
  fi
  if grep -q 'load_path' "$LOGS/commands-$label.html"; then
    note "- Commands page OK"
  else
    note "- :x: Commands page has no load form"
    return 1
  fi
  curl -fsS "$base/Settings/Edit" -o "$LOGS/settings-$label.html" || true
  if curl -fsS -o /dev/null "$base/js/vue.js" && curl -fsS -o /dev/null "$base/css/bootstrap.min.css"; then
    note "- embedded web assets OK"
  else
    note "- :x: embedded web assets missing"
    return 1
  fi
  if [ -z "$(ls -A "$WORK/sample")" ]; then
    note "- :warning: no Unity sample could be downloaded, skipping load/export"
    return 0
  fi
  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 600 --data-urlencode "Path=$WORK/sample" "$base/LoadFolder")
  note "- POST /LoadFolder -> HTTP $code"
  curl -fsS "$base/Commands" -o "$LOGS/commands-loaded-$label.html"
  if grep -q 'export_path' "$LOGS/commands-loaded-$label.html"; then
    note "- Unity files loaded"
  else
    note "- :x: nothing was loaded"
    return 1
  fi
  curl -fsS "$base/" -o "$LOGS/home-loaded-$label.html" || true

  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 900 \
    --data-urlencode "Path=$WORK/out-$label-primary" -d CreateSubfolder=false "$base/Export/PrimaryContent")
  n1=$(find "$WORK/out-$label-primary" -type f 2>/dev/null | wc -l)
  note "- POST /Export/PrimaryContent -> HTTP $code, $n1 files written ($(file_types "$WORK/out-$label-primary"))"
  (cd "$WORK/out-$label-primary" 2>/dev/null && find . -type f | sort) > "$LOGS/export-primary-$label.txt"

  code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 900 \
    --data-urlencode "Path=$WORK/out-$label-project" -d CreateSubfolder=false "$base/Export/UnityProject")
  n2=$(find "$WORK/out-$label-project" -type f 2>/dev/null | wc -l)
  note "- POST /Export/UnityProject -> HTTP $code, $n2 files written ($(file_types "$WORK/out-$label-project"))"
  (cd "$WORK/out-$label-project" 2>/dev/null && find . -type f | sort) > "$LOGS/export-project-$label.txt"

  # Real decoded images prove the texture pipeline works on this runtime.
  local pngs
  pngs=$(find "$WORK/out-$label-primary" "$WORK/out-$label-project" -type f -iname '*.png' 2>/dev/null | wc -l)
  if [ "$pngs" -gt 0 ]; then
    local first
    first=$(find "$WORK/out-$label-primary" "$WORK/out-$label-project" -type f -iname '*.png' -size +1k 2>/dev/null | head -n 1)
    note "- $pngs PNG images exported, e.g. $(basename "$first") ($(stat -c %s "$first" 2>/dev/null) bytes, $(head -c 8 "$first" | od -An -tx1 | tr -d ' \n' | head -c 16))"
  else
    note "- :warning: no PNG images were exported"
  fi

  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    note "- :x: server died during the test"
    return 1
  fi
  if [ "$n1" -gt 0 ] && [ "$n2" -gt 0 ]; then
    return 0
  fi
  note "- :x: an export produced no files"
  return 1
}

echo "== Downloading small Unity test bundles"
for s in banner_1 xinzexi_2_n_tex xinzexi_2_n_tex_mesh atlas_test char_118_yuki.ab; do
  if curl -fsSL --retry 3 --max-time 120 -o "$WORK/sample/$s" \
      "https://media.githubusercontent.com/media/K0lb3/UnityPy/master/tests/samples/$s" \
      && [ "$(stat -c %s "$WORK/sample/$s")" -gt 1000 ] \
      && ! head -c 40 "$WORK/sample/$s" | grep -q "git-lfs"; then
    echo "sample $s: $(stat -c %s "$WORK/sample/$s") bytes, starts with: $(head -c 12 "$WORK/sample/$s" | tr -c '[:print:]' '.')"
  else
    echo "sample $s unavailable"
    rm -f "$WORK/sample/$s"
  fi
done

note "### 1. Negative control: unpatched binary under the Android seccomp filter"
(cd "$(dirname "$ORIG")" && exec "$SIM" "$ALLOWED" "$ORIG" --port $((PORT + 1))) > "$LOGS/console-unpatched.txt" 2>&1 &
NPID=$!
for _ in $(seq 1 40); do
  kill -0 "$NPID" 2>/dev/null || break
  sleep 0.5
done
if kill -0 "$NPID" 2>/dev/null; then
  kill -9 "$NPID"
  wait "$NPID" 2>/dev/null
  note "- :x: the unpatched binary kept running, so the simulator is not effective"
  FAIL=1
else
  wait "$NPID"
  code=$?
  if [ "$code" -eq 159 ]; then
    note "- OK: killed by SIGSYS (exit 159), exactly what happens on a phone"
  else
    note "- :x: unexpected exit code $code (expected 159 = SIGSYS)"
    FAIL=1
  fi
fi

note ""
note "### 2. Patched runtime (build-time patches only, no guard)"
start_server patched 0
if wait_ready patched; then
  functional patched || FAIL=1
else
  FAIL=1
fi
stop_server

note ""
note "### 3. Patched runtime + LD_PRELOAD guard"
start_server guarded 1
if wait_ready guarded; then
  curl -fsS -o /dev/null "http://127.0.0.1:$PORT/Commands" && note "- Commands page OK" || FAIL=1
else
  FAIL=1
fi
stop_server
if grep -h "sigsys-guard" "$LOGS"/console-*.txt > "$LOGS/guard-hits.txt" 2>/dev/null && [ -s "$LOGS/guard-hits.txt" ]; then
  note "- guard caught: $(sort -u "$LOGS/guard-hits.txt" | tr '\n' ';')"
else
  note "- guard had nothing to catch"
fi

note ""
note "### 4. Method address map (Il2CppDumper) on a real IL2CPP game, under the filter"
DUMPER="$RT/il2cppdumper/Il2CppDumper"
run_dumper() { # <label> <use-guard 0|1> -> exit code
  local label="$1" guard="$2"
  server_env
  if [ "$guard" = 1 ]; then
    ENVV+=(LD_PRELOAD="$RT/lib/libsigsys_guard.so")
  fi
  rm -rf "$WORK/mm-$label" && mkdir -p "$WORK/mm-$label"
  (cd "$RT" && exec timeout 1200 env -i "${ENVV[@]}" "$SIM" "$ALLOWED" "$DUMPER" \
      "$SAMPLE2/libil2cpp.so" "$SAMPLE2/global-metadata.dat" "$WORK/mm-$label" < /dev/null) \
      > "$LOGS/console-dumper-$label.txt" 2>&1
}
if [ ! -x "$DUMPER" ]; then
  note "- :x: Il2CppDumper is missing from the runtime"
  FAIL=1
elif [ -z "$SAMPLE2" ] || [ ! -f "$SAMPLE2/libil2cpp.so" ]; then
  note "- :warning: no IL2CPP sample, skipping"
else
  started=$(date +%s)
  run_dumper patched 0
  code=$?
  label=patched
  if [ "$code" -eq 159 ]; then
    note "- build-time patches alone were not enough (SIGSYS); retrying with the guard"
    run_dumper guarded 1
    code=$?
    label=guarded
  fi
  out="$WORK/mm-$label"
  rva=$(grep -c '// RVA: 0x' "$out/dump.cs" 2>/dev/null || echo 0)
  note "- Il2CppDumper ($label) exit $code after $(( $(date +%s) - started )) s; $rva methods with an address in dump.cs"
  (cd "$out" && find . -type f -printf '%s %p\n' | sort -k2) > "$LOGS/dumper-files.txt" 2>/dev/null
  head -n 80 "$out/dump.cs" > "$LOGS/dumper-dump-head.cs" 2>/dev/null
  grep -m 5 -B1 'void Update()' "$out/dump.cs" > "$LOGS/dumper-sample-methods.txt" 2>/dev/null
  if [ "$rva" -gt 100 ] && [ -s "$out/script.json" ] && [ -s "$out/il2cpp.h" ] && [ -s "$out/DummyDll/Assembly-CSharp.dll" ]; then
    note "- dump.cs, script.json ($(stat -c %s "$out/script.json") bytes), il2cpp.h and DummyDll/ written"
  else
    note "- :x: the method map is incomplete"
    tail -n 40 "$LOGS/console-dumper-$label.txt"
    FAIL=1
  fi
fi

note ""
note "### 5. IL2CPP game (APK) through the engine"
GAME_APK="$(ls "$SAMPLE2"/*.apk 2>/dev/null | head -n 1)"
if [ -z "$GAME_APK" ]; then
  note "- :warning: no IL2CPP game APK, skipping"
else
  start_server il2cpp 1
  if wait_ready il2cpp; then
    base="http://127.0.0.1:$PORT"
    code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 900 --data-urlencode "Path=$GAME_APK" "$base/LoadFolder")
    curl -fsS "$base/Commands" -o "$LOGS/commands-il2cpp.html" || true
    if grep -q 'export_path' "$LOGS/commands-il2cpp.html" 2>/dev/null; then
      note "- POST /LoadFolder ($(basename "$GAME_APK")) -> HTTP $code, game loaded"
      code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 1200 \
        --data-urlencode "Path=$WORK/out-il2cpp-project" -d CreateSubfolder=false "$base/Export/UnityProject")
      n=$(find "$WORK/out-il2cpp-project" -type f 2>/dev/null | wc -l)
      cs=$(find "$WORK/out-il2cpp-project" -type f -name '*.cs' 2>/dev/null | wc -l)
      note "- POST /Export/UnityProject -> HTTP $code, $n files ($(file_types "$WORK/out-il2cpp-project")), $cs C# files"
      (cd "$WORK/out-il2cpp-project" 2>/dev/null && find . -type f | sort) > "$LOGS/export-il2cpp-project.txt"
      first=$(grep -rl --include='*.cs' -E 'class [A-Za-z]+ : MonoBehaviour' "$WORK/out-il2cpp-project" 2>/dev/null | head -n 1)
      [ -n "$first" ] && head -c 3000 "$first" > "$LOGS/il2cpp-script-sample.cs"
      grep -h "ProjectVersion\|m_EditorVersion" -r "$WORK/out-il2cpp-project" --include=ProjectVersion.txt 2>/dev/null | head -n 2 > "$LOGS/il2cpp-project-version.txt"
      # Level preview: the same game exported as primary content -> one GLB per scene.
      code=$(curl -sS -o /dev/null -w '%{http_code}' --max-time 1200 \
        --data-urlencode "Path=$WORK/out-il2cpp-primary" -d CreateSubfolder=false "$base/Export/PrimaryContent")
      (cd "$WORK/out-il2cpp-primary" 2>/dev/null && find . -type f -name '*.glb' -printf '%s %p\n' | sort -k2) > "$LOGS/il2cpp-glb.txt"
      (cd "$WORK/out-il2cpp-primary" 2>/dev/null && find . -type f | sort) > "$LOGS/export-il2cpp-primary.txt"
      nglb=$(wc -l < "$LOGS/il2cpp-glb.txt")
      note "- POST /Export/PrimaryContent -> HTTP $code, $nglb GLB files (scenes and models)"
      for js in babylon.js babylonjs.loaders.min.js; do
        sz=$(curl -fsS "$base/js/$js" -o "$WORK/$js" -w '%{size_download}' 2>/dev/null || echo 0)
        note "- /js/$js served by the engine: $sz bytes"
      done
      if [ -n "$KIT" ]; then
        mkdir -p "$KIT/glb"
        cp "$WORK"/babylon.js "$WORK"/babylonjs.loaders.min.js "$KIT/" 2>/dev/null
        (cd "$WORK/out-il2cpp-primary" && find . -type f -name '*.glb' -size -40M -print0 | xargs -0 -r -I{} cp --parents {} "$KIT/glb/")
        cp "$LOGS/il2cpp-glb.txt" "$KIT/" 2>/dev/null
        # small scene GLBs also go into the CI report (pushed to git) for viewer testing
        mkdir -p "$LOGS/viewer-glb"
        (cd "$WORK/out-il2cpp-primary" && { find . -type f -path '*SceneHierarchyObject*' -name '*.glb' -size -25M;
           find . -type f -name '*.glb' -size -25M ! -path '*SceneHierarchyObject*'; } | head -n 8 | while read -r g; do
           cp --parents "$g" "$LOGS/viewer-glb/"; done)
      fi
    else
      note "- :warning: POST /LoadFolder -> HTTP $code, but nothing was loaded"
    fi
    kill -0 "$SERVER_PID" 2>/dev/null || { note "- :x: server died with the IL2CPP game"; FAIL=1; }
  else
    FAIL=1
  fi
  stop_server
fi

note ""
note "### 6. Private engine socket (Kestrel on a Unix socket, no TCP port)"
SOCK="$WORK/engine.sock"
rm -f "$SOCK"
EXTRA_ENV=("Kestrel__Endpoints__Private__Url=http://unix:$SOCK")
start_server socket 1
EXTRA_ENV=()
ok=0
for _ in $(seq 1 240); do
  kill -0 "$SERVER_PID" 2>/dev/null || break
  if [ -S "$SOCK" ] && curl -fsS -o /dev/null --max-time 5 --unix-socket "$SOCK" "http://localhost/Commands"; then
    ok=1
    break
  fi
  sleep 0.5
done
if [ "$ok" = 1 ]; then
  if curl -fsS -o /dev/null --max-time 3 "http://127.0.0.1:$PORT/" 2>/dev/null; then
    note "- :warning: the socket works, but TCP port $PORT is still open"
  else
    note "- OK: the engine answers on the private socket and has no TCP port"
  fi
  curl -fsS --unix-socket "$SOCK" "http://localhost/css/site.css" -o /dev/null && note "- static files OK over the socket"
else
  note "- :warning: the engine did not answer on the private socket (the app then falls back to TCP)"
  tail -n 30 "$LOGS/console-socket.txt"
fi
stop_server

rm -rf "$WORK"
if [ "$FAIL" -ne 0 ]; then
  note ""
  note "**Runtime test FAILED**"
  exit 1
fi
note ""
note "**Runtime test passed**"
