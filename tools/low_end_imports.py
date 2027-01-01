# Smaller picture formats for cheap phones: ETC2 is read by the graphics chip of every
# phone with OpenGL ES 3 and needs half the memory of the best ASTC quality.
# python3 low_end_imports.py <project>
import sys,glob,re
for f in glob.glob(sys.argv[1]+'/**/*.import',recursive=True):
    s=open(f).read()
    if 'importer="texture"' not in s: continue
    keep='/light_night/' in f
    s=re.sub(r'compress/high_quality=\w+','compress/high_quality='+('true' if keep else 'false'),s)
    open(f,'w').write(s)
