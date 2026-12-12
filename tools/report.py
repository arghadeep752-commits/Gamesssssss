#!/usr/bin/env python3
"""Short report on what AssetRipper exported. usage: report.py <project dir> <report.md>"""
import os, re, sys
proj, out = sys.argv[1], sys.argv[2]
counts, sizes = {}, {}
for root, _d, files in os.walk(os.path.join(proj, 'Assets')):
    for f in files:
        if f.endswith('.meta'): continue
        ext = os.path.splitext(f)[1].lower() or '(none)'
        counts[ext] = counts.get(ext, 0) + 1
        sizes[ext] = sizes.get(ext, 0) + os.path.getsize(os.path.join(root, f))
scenes = sorted(os.path.relpath(os.path.join(r, f), proj) for r, _d, fs in os.walk(os.path.join(proj, 'Assets')) for f in fs if f.endswith('.unity'))
scripts = [os.path.join(r, f) for r, _d, fs in os.walk(os.path.join(proj, 'Assets')) for f in fs if f.endswith('.cs')]
game_scripts = [p for p in scripts if '/Assembly-CSharp/' in p.replace('\\', '/')]
sample = next((p for p in game_scripts if os.path.basename(p) == 'MainMenuManager.cs'), game_scripts[0] if game_scripts else None)
with open(out, 'w') as w:
    w.write('# Decompiled Unity project: what is inside\n\n')
    w.write(f'Scenes: {len(scenes)}\n\n' + ''.join(f'- {s}\n' for s in scenes) + '\n')
    w.write(f'C# scripts: {len(scripts)} in total, {len(game_scripts)} from the game itself (Assembly-CSharp)\n\n')
    w.write('| file type | files | MB |\n|---|---:|---:|\n')
    for ext, n in sorted(counts.items(), key=lambda x: -sizes[x[0]])[:15]:
        w.write(f'| {ext} | {n} | {sizes[ext] / 1048576:.1f} |\n')
    if sample:
        w.write(f'\nExample game script ({os.path.relpath(sample, proj)}), first 60 lines:\n\n```csharp\n')
        w.write(''.join(open(sample, encoding='utf-8', errors='replace').readlines()[:60]))
        w.write('```\n')
print(open(out).read()[:4000])
