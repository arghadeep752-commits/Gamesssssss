# bash film.sh <game copy> <pictures>
cp "$(dirname "$0")/play.gd" "$1/play_base.gd"; cp "$(dirname "$0")/film.gd" "$1/film.gd"; cd "$1"; mkdir -p "$2"; export OUT="$2"
timeout 850 xvfb-run -a -s "-screen 0 1280x720x24" /home/user/gd/godot --path . --rendering-driver vulkan --rendering-method mobile --audio-driver Dummy --resolution 960x432 --fixed-fps 60 -s film.gd; rm -f play_base.gd* film.gd*
