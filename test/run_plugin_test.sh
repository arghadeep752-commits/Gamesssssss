#!/bin/bash
# Runs all editor tools in a real desktop Godot. Usage: test/run_plugin_test.sh <godot binary>
set -u
GODOT=$1
HERE=$(cd "$(dirname "$0")/.." && pwd)
WORK=$(mktemp -d)
cp -r "$HERE/test/harness/." "$WORK/"
cp -r "$HERE/addon/gmcp" "$WORK/addons/gmcp"
echo "project: $WORK"
export HOME=${TEST_HOME:-$HOME}
timeout 400 xvfb-run -a -s "-screen 0 1600x900x24" "$GODOT" --path "$WORK" --editor --rendering-method gl_compatibility --resolution 1500x800 2>&1
echo "exit: $?"
