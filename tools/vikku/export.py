"""Vikku's mesh, skeleton and weights for Unity.  python3 export.py OUT.bytes
z-up facing -y  ->  Unity y-up facing +z:  (x, y, z) -> (-x, z, -y)"""
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "../house"), os.path.join(HERE, "../common")]
from colours import COL, EMIT  # noqa: E402
from export_util import Writer, encode  # noqa: E402
import vikku as K  # noqa: E402

U = lambda a: np.asarray(a, np.float32) @ np.array([[-1, 0, 0], [0, 0, -1], [0, 1, 0]], np.float32)
KIND = {"tracksuit_teal": "cloth", "tracksuit_dark": "cloth", "lungi_grey": "cloth", "lungi_check": "cloth", "lungi_border": "cloth", "cardboard": "card",
        "print_skin": "card", "print_white": "card", "print_hair": "card"}
s = K.build()
acc, fn = {}, []
for f in s.g.F:
    p = [s.g.V[i] for i in f]
    n = np.cross(p[1] - p[0], p[2] - p[0]) + (np.cross(p[2] - p[0], p[3] - p[0]) if len(p) > 3 else 0)
    n = n / max(np.linalg.norm(n), 1e-12)
    fn.append(n)
    for i in f:
        acc.setdefault(i, []).append(n)
V, NR, UV, C, BI, BW, tri = [], [], [], [], [], [], {}
seen = {}
for f, uv, m, n in zip(s.g.F, s.g.UV, s.g.M, fn):
    ids = []
    for i, q in zip(f, uv):
        c = sum(k for k in acc[i] if k @ n > .5)
        c = c / max(np.linalg.norm(c), 1e-9)
        key = (i, m, tuple(np.round(c, 2)))
        if key not in seen:
            seen[key] = len(V)
            w = sorted(((v, K.NAMES.index(j)) for j, v in s.w[i].items() if v > 0), reverse=True)[:4]
            t = sum(v for v, _ in w)
            w += [(0.0, 0)] * (4 - len(w))
            V.append(s.g.V[i]); NR.append(c); UV.append(q); C.append(COL.get(m, EMIT.get(m)))
            BI.append([j for _, j in w]); BW.append([v / t for v, _ in w])
        ids.append(seen[key])
    k = "glow" if m in EMIT else KIND.get(m, "plain")
    for a in range(1, len(ids) - 1):
        tri.setdefault(k, []).extend((ids[0], ids[a + 1], ids[a]))
w = Writer()
w.i(0x4B4B4956, len(V))
w.a(U(V), np.float32); w.a(U(NR), np.float32); w.a(UV, np.float32); w.a(encode(np.array(C, float)), np.uint8); w.a(BI, np.int32); w.a(BW, np.float32)
w.i(len(tri))
for k in sorted(tri):
    w.s(k); w.i(len(tri[k])); w.a(tri[k], np.int32)
w.i(len(K.NAMES))
for n in K.NAMES:
    w.s(n); w.i(K.NAMES.index(K.J[n][0]) if K.J[n][0] else -1); w.f(*U([K.REST[n]])[0])
w.save(sys.argv[1])
print("vikku: %d vertices, %d triangles, %d bones" % (len(V), sum(map(len, tri.values())) // 3, len(K.NAMES)))
