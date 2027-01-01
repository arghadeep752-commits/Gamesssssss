# Lists all files of game/ with their checksums, so that fetch.gd on the phone can
# get what is new there.
import hashlib,json,os
R='/home/claude/repo/game'; L=[]
for d,_,fs in os.walk(R):
    for f in fs:
        p=os.path.join(d,f); r=os.path.relpath(p,R)
        if r in('project.godot','export_presets.cfg','icon.svg') or r.endswith(('.uid','.import')): continue
        b=open(p,'rb').read(); L.append([r,hashlib.sha256(b).hexdigest(),len(b)])
json.dump(sorted(L),open('/home/claude/repo/phone_files.json','w'))
print(len(L),sum(x[2] for x in L)/1e6,'MB')
