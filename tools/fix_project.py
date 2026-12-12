#!/usr/bin/env python3
"""Fixes the AssetRipper export so Unity can open it on Linux.
usage: fix_project.py <project dir> <AuxiliaryFiles dir>
 1. files whose names differ only in upper/lower case: the extra ones get "_2", "_3" ... (with their .meta;
    Unity refers to assets by GUID, so nothing else changes)
 2. ICSharpCode.SharpZipLib.dll (used by TriLib's zip loader) is copied in from the game's assemblies
 3. the real Unity packages that replace stand-in DLLs are added to Packages/manifest.json"""
import json, os, shutil, sys

proj, aux = sys.argv[1], sys.argv[2]
renamed = 0
for dp, dn, fn in os.walk(os.path.join(proj, 'Assets')):
    groups = {}
    for f in sorted(fn):
        if f.endswith('.meta'): continue
        groups.setdefault(f.lower(), []).append(f)
    taken = {f.lower() for f in fn}
    for low, names in groups.items():
        for extra in names[1:]:
            stem, ext = os.path.splitext(extra)
            k = 2
            while f'{stem}_{k}{ext}'.lower() in taken: k += 1
            new = f'{stem}_{k}{ext}'; taken.add(new.lower())
            os.rename(os.path.join(dp, extra), os.path.join(dp, new))
            if os.path.exists(os.path.join(dp, extra + '.meta')):
                os.rename(os.path.join(dp, extra + '.meta'), os.path.join(dp, new + '.meta'))
            renamed += 1
            print(f'renamed {os.path.relpath(os.path.join(dp, extra), proj)} -> {new}')
print('case collisions fixed:', renamed)

src = None
for dp, dn, fn in os.walk(aux):
    if 'ICSharpCode.SharpZipLib.dll' in fn: src = os.path.join(dp, 'ICSharpCode.SharpZipLib.dll'); break
dst = os.path.join(proj, 'Assets', 'Plugins', 'ICSharpCode.SharpZipLib.dll')
if src and not os.path.exists(dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy(src, dst); print('added', dst)
elif not src:
    for f in ('AssetLoaderZip.cs', 'ZipLoadCustomContextData.cs'):
        for dp, dn, fn in os.walk(os.path.join(proj, 'Assets')):
            if f in fn:
                for q in (os.path.join(dp, f), os.path.join(dp, f + '.meta')):
                    if os.path.exists(q): os.remove(q)
                print('removed', f, '(no SharpZipLib in the game assemblies)')

m = os.path.join(proj, 'Packages', 'manifest.json')
os.makedirs(os.path.dirname(m), exist_ok=True)
man = json.load(open(m)) if os.path.exists(m) else {'dependencies': {}}
deps = man.setdefault('dependencies', {})
for name, ver in (('com.unity.ugui', '2.0.0'), ('com.unity.ai.navigation', '2.0.9')):
    deps.setdefault(name, ver)
json.dump(man, open(m, 'w'), indent=2)
print('manifest:', json.dumps(deps))
