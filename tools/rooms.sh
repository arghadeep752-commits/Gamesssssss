# Takes the pictures of the rooms: bash rooms.sh <game copy> <picture.png>
cd "$1"; cp sky/night_look.gdshaderinc /tmp/look.inc
python3 - <<'P'
import re
p='sky/night_look.gdshaderinc'; s=open(p).read()
i=s.index('vec3 night_grade('); j=s.index('{',i); open(p,'w').write(s[:j]+'{\n\treturn color;\n}\n')
P
export OUT="$2" TOOLS=/home/user/repo/tools
/home/user/gd/godot --headless --import --path . > /home/user/imp.log 2>&1
timeout 800 xvfb-run -a -s "-screen 0 1280x720x24" /home/user/gd/godot --path . --rendering-driver vulkan --rendering-method mobile --audio-driver Dummy --resolution 640x360 -s $TOOLS/rooms.gd; cp /tmp/look.inc sky/night_look.gdshaderinc
