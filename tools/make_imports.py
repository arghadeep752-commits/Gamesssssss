#!/usr/bin/env python3
"""Writes the .import files of the project. Usage: make_imports.py <project>"""
import os,sys,re,hashlib
P=sys.argv[1]
def uid(q):
    a='abcdefghijklmnopqrstuvwxy012345678'; h=int(hashlib.sha256(q.encode()).hexdigest(),16); return a[h%25]+''.join(a[(h>>(8*i+8))%34] for i in range(11))
TEX='''compress/mode=%d
compress/high_quality=true
mipmaps/generate=%s
mipmaps/limit=-1
process/fix_alpha_border=true
process/premult_alpha=false
detect_3d/compress_to=0
'''
def glb(solid,script,tangents=False):
    return f'''nodes/use_name_suffixes={str(solid).lower()}
nodes/use_node_type_suffixes={str(solid).lower()}
meshes/ensure_tangents={str(tangents).lower()}
meshes/generate_lods=false
meshes/create_shadow_meshes=false
meshes/light_baking=1
animation/import=false
import_script/path="{script}"
gltf/naming_version=2
gltf/embedded_image_handling=1
'''
n=0
for d,_,F in os.walk(P):
    if '/.godot' in d or '/addons' in d: continue
    for f in sorted(F):
        p=os.path.join(d,f); q=os.path.relpath(p,P); e=f.rsplit('.',1)[-1].lower()
        if e in ('png','jpg'):
            light=q.startswith('hotel/light_night/') or f in ('ground_mask.png',) or q=='sky/night_photo.png'
            imp,typ,par='texture','CompressedTexture2D',TEX%(2,'false' if light and f!='ground_mask.png' else 'true')
        elif e=='svg': imp,typ,par='texture','CompressedTexture2D','compress/mode=0\nmipmaps/generate=true\nmipmaps/limit=-1\nsvg/scale=1.0\ndetect_3d/compress_to=0\n'
        elif e=='wav': imp,typ,par='wav','AudioStreamWAV','force/8_bit=false\nforce/mono=false\nforce/max_rate=false\nedit/trim=false\nedit/normalize=false\nedit/loop_mode=0\nedit/loop_begin=0\nedit/loop_end=-1\ncompress/mode=%d\n'%(2 if q.startswith('mission/') else 0)
        elif e=='mp3': imp,typ,par='mp3','AudioStreamMP3','loop=false\nloop_offset=0\nbpm=0\nbeat_count=0\nbar_beats=4\n'
        elif e=='ttf': imp,typ,par='font_data_dynamic','FontFile','antialiasing=1\ngenerate_mipmaps=false\nhinting=1\nsubpixel_positioning=1\ncompress=true\n'
        elif e=='glb':
            s={'hotel/hotel.glb':'res://hotel/hotel_import.gd','hotel/outside/outside.glb':'res://hotel/outside/outside_import.gd'}.get(q,'')
            imp,typ,par='scene','PackedScene',glb(bool(s),s,q.startswith('player/arm'))
        else: continue
        old=open(p+'.import').read() if os.path.exists(p+'.import') else ''; m=re.search(r'uid="uid://([a-z0-9]+)"',old); u=m.group(1) if m else uid(q)
        ver='importer_version=1\n' if imp in('scene',) else ''
        open(p+'.import','w').write(f'[remap]\n\nimporter="{imp}"\n{ver}type="{typ}"\nuid="uid://{u}"\n\n[deps]\n\nsource_file="res://{q}"\n\n[params]\n\n{par}'); n+=1
print(n,'import files')
