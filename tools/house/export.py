"""Bakes the light into the house's vertices and writes the files Unity builds from.
  python3 export.py OUT_DIR [PREVIEW.jpg]     house.bytes, probes.bytes, level.json
Every vertex stores paint colour x light twice: lights on, and the finale after the stream is cut."""
import json
import math
import os
import struct
import sys
import time

import numpy as np
from numba import njit, prange

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arch  # noqa: E402
import layout as L  # noqa: E402
import props  # noqa: E402
import trace as T  # noqa: E402
from colours import COL, EMIT  # noqa: E402
from geo import Geo, rot_z  # noqa: E402

CELL = 0.2
RAYS = int(os.environ.get('RAYS', 110))
# which real photo gives a material its surface; everything else gets fine grain only
SLOT = {}
for slot, names in {
    "wallpaint": "oil_green oil_brown oil_blue distemper_cream distemper_yellow distemper_blue ceiling_white reveal paint_patch ext_paint",
    "plaster": "bare_plaster", "oxide": "red_oxide", "terrazzo": "terrazzo sill", "cement": "cement threshold roof ground", "tiles": "tile_white tile_floor",
    "wood": "door_varnish rail_wood sunmica_wood plywood cork cane", "metal": "almirah_steel steel_worn aluminium_old grille_iron gas_red enamel_cream",
    "cloth": "cushion_mustard cloth_check cloth_black cloth_teal cloth_white sheet_white sheet_grey quilt_teal chroma_green ticking_stripe jute lampshade foam_grey",
    "card": "cardboard paper_white", "leather": "rexine_brown leather_brown"}.items():
    for n in names.split():
        SLOT[n] = slot
FINALE = [("moon", 1.9, -2.5, 4.2, 0.5, 60, (.35, .5, 1.0)), ("moon", 9.6, -2.5, 4.4, 0.5, 60, (.35, .5, 1.0)), ("moon", 14.5, 4.0, 4.6, 0.5, 70, (.35, .5, 1.0)),
          ("moon", 14.5, 7.0, 6.5, 0.5, 60, (.35, .5, 1.0)), ("moon", -2.5, 2.4, 6.0, 0.5, 50, (.35, .5, 1.0)), ("moon", 5.7, -2.5, 6.2, 0.5, 60, (.35, .5, 1.0)),
          ("moon", 9.9, 11.5, 3.6, 0.5, 60, (.35, .5, 1.0)), ("bolt", 6.56, .42, 1.45, 0.03, 1.1, (.25, 1.0, .35))]


@njit(parallel=True, fastmath=True, cache=True)
def bake(P, Nr, rays, A, E1, E2, Nn, col, em, lo, hi, N, LP, LR, LC):
    out, bounce, dom = np.zeros((len(P), 3)), np.zeros((len(P), 3)), np.zeros((len(P), 3))
    nl = len(LP)
    for v in prange(len(P)):
        pw = np.zeros(nl)
        np.random.seed(v * 31 + 7)
        n0, o0 = Nr[v], P[v]
        free = (n0 * n0).sum() < .5                                 # a probe in the air: light from every side
        for k in range(nl):
            d2 = ((LP[k] - o0) ** 2).sum()
            if d2 > 196:
                continue
            for q in range(20):
                l = LP[k] + (np.random.rand(3) * 2 - 1) * LR[k] - o0
                r2 = max((l * l).sum(), .02)
                l /= np.sqrt(r2)
                c = .5 if free else (n0 * l).sum()
                if c <= 0:
                    continue
                t, j = T.hit(o0, l, max(np.sqrt(r2) - LR[k] * 1.8 - .02, .01), True, A, E1, E2, lo, hi, N)
                if j < 0:
                    e = LC[k] * (c / (12.566 * r2) / 20)
                    out[v] += np.minimum(e, 2.0)
                    dom[v] += l * e.sum()
        ind = np.zeros(3)
        for s in range(rays):
            o, d, thr, n = o0.copy(), np.zeros(3), np.ones(3), n0.copy()
            for b in range(3):
                a, z = 6.28318 * np.random.rand(), np.random.rand() * 2 - 1
                q = np.sqrt(1 - z * z)
                d[0], d[1], d[2] = q * np.cos(a), q * np.sin(a), z
                if b == 0:
                    if not free:
                        d += n0
                else:
                    d += n
                d /= np.sqrt((d * d).sum()) + 1e-9
                t, i = T.hit(o, d, 1e9, False, A, E1, E2, lo, hi, N)
                if i < 0:
                    ind[0] += thr[0] * .004
                    ind[1] += thr[1] * .006
                    ind[2] += thr[2] * .012
                    break
                if em[i, 0] > 0:
                    break
                n = Nn[i] if (Nn[i] * d).sum() < 0 else -Nn[i]
                o = o + d * t + n * 1e-3
                thr = thr * col[i]
                tot = 0.0
                for k in range(nl):
                    l = LP[k] - o
                    r2 = max((l * l).sum(), .05)
                    pw[k] = LC[k].sum() / r2 * max((n * l).sum() / np.sqrt(r2), 0.0)
                    tot += pw[k]
                if tot <= 0:
                    continue
                pick, k = np.random.rand() * tot, 0
                while k < nl - 1 and pick > pw[k]:
                    pick -= pw[k]
                    k += 1
                if pw[k] <= 0:
                    continue
                l = LP[k] - o
                r2 = max((l * l).sum(), .05)
                l /= np.sqrt(r2)
                ts, j = T.hit(o, l, max(np.sqrt(r2) - LR[k] * 1.8 - .02, .01), True, A, E1, E2, lo, hi, N)
                if j < 0:
                    ind += np.minimum(thr * LC[k] * ((n * l).sum() / (12.566 * r2) * tot / pw[k]), 1.5)
        bounce[v] = ind / rays
    return out, bounce, dom


@njit(parallel=True, fastmath=True)
def view(w, h, eye, F, R, Up, fov, A, E1, E2, lo, hi, N, VC):
    out = np.zeros((h, w, 3))
    for y in prange(h):
        for x in range(w):
            for sx in (.25, .75):
                for sy in (.25, .75):
                    d = F + R * (((x + sx) / w * 2 - 1) * fov * w / h) + Up * ((1 - (y + sy) / h * 2) * fov)
                    d /= np.sqrt((d * d).sum())
                    t, i = T.hit(eye, d, 1e9, False, A, E1, E2, lo, hi, N)
                    if i >= 0:
                        p = eye + d * t - A[i]
                        a, b, c = (E1[i] * E1[i]).sum(), (E1[i] * E2[i]).sum(), (E2[i] * E2[i]).sum()
                        g, k = (p * E1[i]).sum(), (p * E2[i]).sum()
                        q = a * c - b * b
                        u, v = (c * g - b * k) / q, (a * k - b * g) / q
                        out[y, x] += (VC[i, 0] * (1 - u - v) + VC[i, 1] * u + VC[i, 2] * v) / 4
    return out


def smooth(P, Nr, E, sigma=.32, k=40, rounds=2):
    from scipy.spatial import cKDTree
    d, i = cKDTree(P).query(P, k=min(k, len(P)))
    w = np.exp(-d * d / (2 * sigma * sigma)) * np.clip((Nr[i] * Nr[:, None]).sum(2), 0, 1) ** 6 + 1e-9
    w /= w.sum(1, keepdims=True)
    for _ in range(rounds):
        E = (E[i] * w[..., None]).sum(1)
    return E


def refine(g):
    """Faces -> triangles with flat or smooth corner normals; big quads are split so light can vary across them."""
    acc = {}
    fn = []
    for f in g.F:
        p = [g.V[i] for i in f]
        n = np.cross(p[1] - p[0], p[2] - p[0]) + (np.cross(p[2] - p[0], p[3] - p[0]) if len(p) > 3 else 0)
        n = n / max(np.linalg.norm(n), 1e-12)
        fn.append(n)
        for i in f:
            acc.setdefault(i, []).append(n)
    V, NR, UV, M, PULL = [], [], [], [], []
    for f, uv, m, n in zip(g.F, g.UV, g.M, fn):
        p = [np.asarray(g.V[i], float) for i in f]
        cn = [sum(k for k in acc[i] if k @ n > .72) for i in f]
        cn = [c / max(np.linalg.norm(c), 1e-9) for c in cn]
        mid = sum(p) / len(p)
        if len(p) == 4:
            far = np.linalg.norm(mid[:2] - np.array([6.0, 4.5])) > 10 or m == "ground"
            a = 1 if far else min(40, max(1, int(math.ceil(max(np.linalg.norm(p[1] - p[0]), np.linalg.norm(p[2] - p[3])) / CELL))))
            b = 1 if far else min(40, max(1, int(math.ceil(max(np.linalg.norm(p[3] - p[0]), np.linalg.norm(p[2] - p[1])) / CELL))))
            U = [np.asarray(q, float) for q in uv]
            mix = lambda q, s, t: (q[0] * (1 - s) + q[1] * s) * (1 - t) + (q[3] * (1 - s) + q[2] * s) * t
            for i in range(a):
                for j in range(b):
                    c = [(i / a, j / b), ((i + 1) / a, j / b), ((i + 1) / a, (j + 1) / b), (i / a, (j + 1) / b)]
                    for tri in ((0, 1, 2), (0, 2, 3)) if (i + j) % 2 else ((0, 1, 3), (1, 2, 3)):
                        for k in tri:
                            V.append(mix(p, *c[k])); NR.append(mix(cn, *c[k])); UV.append(mix(U, *c[k])); PULL.append(mid)
                        M.append(m)
        else:
            for k in range(1, len(p) - 1):
                for i in (0, k, k + 1):
                    V.append(p[i]); NR.append(cn[i]); UV.append(np.asarray(uv[i], float)); PULL.append(mid)
                M.append(m)
    return [np.array(q) for q in (V, NR, UV)] + [M, np.array(PULL)]


def lights(rows):
    return (np.array([r[1:4] for r in rows], float), np.array([r[4] for r in rows], float), np.array([np.array(r[6]) * r[5] for r in rows], float))


def u3(a):
    return np.asarray(a, np.float32)[:, [0, 2, 1]]                  # z up -> Unity's y up


class W:
    def __init__(self):
        self.b = []

    def i(self, *v): self.b.append(struct.pack("<%di" % len(v), *v))
    def f(self, *v): self.b.append(struct.pack("<%df" % len(v), *map(float, v)))
    def s(self, t): t = t.encode(); self.i(len(t)); self.b.append(t)
    def a(self, x, dt): self.b.append(np.ascontiguousarray(x, dt).tobytes())
    def save(self, p): open(p, "wb").write(b"".join(self.b))


def enc(c):
    return np.round(np.sqrt(np.clip(c / 4.0, 0, 1)) * 255).astype(np.uint8)


def write(w, name, pivot, V, NR, UV, M, C1, C2):
    """One object: shared vertices, one sub-mesh per surface kind."""
    kind = ["sky" if m in ("far_window", "sky_low", "sky_high") else "glow" if m in EMIT else "glass" if m == "glass" else SLOT.get(m, "plain") for m in M]
    key = np.concatenate([np.round(V, 4), np.round(NR, 2), np.round(UV, 3), C1, C2], axis=1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1, 3)
    w.s(name); w.f(pivot[0], pivot[2], pivot[1]); w.i(len(first))
    w.a(u3(V[first] - np.asarray(pivot)), np.float32); w.a(u3(NR[first]), np.float32); w.a(UV[first], np.float32)
    w.a(C1[first], np.uint8); w.a(C2[first], np.uint8)
    ks = sorted(set(kind))
    w.i(len(ks))
    for k in ks:
        t = inv[[q == k for q in kind]][:, [0, 2, 1]].reshape(-1)
        w.s(k); w.i(len(t)); w.a(t, np.int32)
    return len(first), len(inv)


def moving_things(out):
    import items
    _, moving = arch.build()
    moving.update({n: (g, (6.2, .19, 0) if n == "door_chain" else (0, 0, 0)) for n, g in items.build().items()})
    w = W()
    w.i(len(moving))
    for n, (g, pv) in moving.items():
        V, NR, UV, M, _ = refine(g)
        c = enc(np.array([COL.get(m, EMIT.get(m, (.5, .5, .5))) for m in M], float).repeat(3, 0))
        write(w, n, (0, 0, 0), V, NR, UV, M, c, c)                  # lit by the probes in the game
        w.f(pv[0], pv[2], pv[1])
    w.save(os.path.join(out, "moving.bytes"))
    print("moving things:", ", ".join(moving))


def level(out):
    U = lambda x, y, z=0.0: [round(x, 3), round(z, 3), round(y, 3)]
    data = {
        "rooms": [{"name": r[0], "floor": r[1], "label": r[3], "x0": r[2][0], "z0": r[2][1], "x1": r[2][2], "z1": r[2][3]} for r in L.ROOMS],
        "walls": [{"floor": f, "alongX": ax == "x", "line": c, "a": a, "b": b, "t": t, "openings": [{"a": o[0], "b": o[1], "z0": o[2], "z1": o[3], "kind": o[4]} for o in ops]} for f, ax, c, a, b, t, ops in L.WALLS],
        "doors": [{"name": o[5], "floor": f, "alongX": ax == "x", "line": c, "a": o[0], "b": o[1], "h": o[3], "room": L.DOORS[o[5]]["room"], "into": L.DOORS[o[5]]["into"][0] or L.DOORS[o[5]]["into"][1],
                   "lock": L.DOORS[o[5]]["lock"] or "", "label": L.DOORS[o[5]]["label"]} for f, ax, c, a, b, t, ops in L.WALLS for o in ops if len(o) > 5],
        "furniture": [{"kind": k, "pos": U(x, y, z), "yaw": -yaw, "room": rm, "size": [L.FOOT[k][0], L.FOOT[k][2], L.FOOT[k][1]], "solid": bool(L.FOOT[k][3])} for k, x, y, z, yaw, rm, d in L.FURNITURE],
        "items": [{"id": k, "label": v[0], "spots": [c for s in v[1] for c in U(*s[:3])]} for k, v in L.ITEMS.items()],
        "patrol": [c for x, y, f in L.PATROL for c in U(x, y, L.floor_z(f))], "spawn": U(L.SPAWN[0], L.SPAWN[1], L.floor_z(L.SPAWN[2])), "vikku": U(L.VIKKU_START[0], L.VIKKU_START[1], 0),
        "stair": {"x0": L.STAIR["x0"], "x1": L.STAIR["x1"], "z0": L.STAIR["y0"], "z1": L.STAIR["y1"], "h": L.H1}, "width": L.W, "depth": L.D, "storey": L.H1, "hides": list(L.HIDES)}
    json.dump(data, open(os.path.join(out, "level.json"), "w"), separators=(",", ":"))


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    moving_things(out)
    t0 = time.time()
    rooms, moving = arch.build()
    for k, x, y, z, yaw, rm, d in L.FURNITURE:
        rooms[rm].merge(props.make(k), R=rot_z(yaw), T=(x, y, z))
    S = T.scene(closed=True)
    on, off = lights(L.LIGHTS), lights(FINALE)
    w, tot, seen = W(), [0, 0], []
    names = [n for n in rooms if len(rooms[n].F)]
    w.i(0x4C565645, len(names))
    for n in names:
        V, NR, UV, M, PULL = refine(rooms[n])
        em = np.array([EMIT.get(m, (0, 0, 0)) for m in M], float).repeat(3, 0)
        al = np.array([COL.get(m, (.5, .5, .5)) for m in M], float).repeat(3, 0)
        d = PULL - V
        pos = V + d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6) * np.minimum(.03, np.linalg.norm(d, axis=1, keepdims=True) * .3) + NR * .012
        q, first, inv = np.unique(np.round(np.concatenate([pos, NR], 1), 2), axis=0, return_index=True, return_inverse=True)
        inv = inv.reshape(-1)
        cols = []
        for LP, LR, LC in (on, off):
            e, b, _ = bake(pos[first], NR[first], RAYS, *S, LP, LR, LC)
            if LP is off[0]:                                    # window bars are finer than the mesh: soften the moonlight
                e = smooth(pos[first], NR[first], e, .22, 30, 2)
            e = e + smooth(pos[first], NR[first], b)
            own = np.array([m not in ("far_window", "sky_low", "sky_high") for m in M]).repeat(3)[:, None]
            cols.append(enc(np.where(em.sum(1, keepdims=True) > 0, np.where(own, em * .6, em), e[inv] * al)))
        nv, nt = write(w, n, (0, 0, 0), V, NR, UV, M, *cols)
        tot[0] += nv; tot[1] += nt
        seen.append((V, cols))
        print("  %-8s %6d vertices %6d triangles, %6d light samples  %4.0fs" % (n, nv, nt, len(first), time.time() - t0), flush=True)
    w.save(os.path.join(out, "house.bytes"))
    step, nx, ny, hs = .5, int(L.W / .5), int(L.D / .5), (.4, 1.4)
    pts = np.array([(((i + .5) * step), (j + .5) * step, f * L.H1 + h) for f in (0, 1) for h in hs for j in range(ny) for i in range(nx)])
    p = W(); p.i(nx, ny, 4); p.f(step)
    for LP, LR, LC in (on, off):
        e, b, dm = bake(pts, np.zeros_like(pts), 200, *S, LP, LR, LC)
        e = e + b
        p.a(e, np.float32)
        p.a(u3(dm / np.maximum(np.linalg.norm(dm, axis=1, keepdims=True), 1e-6)), np.float32)
    p.save(os.path.join(out, "probes.bytes"))
    level(out)
    print("house: %d vertices, %d triangles, %.1f MB, %.0fs" % (tot[0], tot[1], os.path.getsize(os.path.join(out, "house.bytes")) / 1e6, time.time() - t0))
    if len(sys.argv) > 2:
        from PIL import Image
        V = np.concatenate([s[0] for s in seen])
        A, B, C = V[0::3], V[1::3], V[2::3]
        ok = np.linalg.norm(np.cross(B - A, C - A), axis=1) > 1e-10
        o, lo, hi, N = T.bvh(A[ok], B[ok], C[ok])
        A, B, C = A[ok][o], B[ok][o], C[ok][o]
        ims = []
        for name, st in (("hall", 0), ("drawing", 0), ("bedroom", 0), ("kitchen", 0), ("studio", 0), ("edit", 0), ("landing", 0), ("hall", 1), ("bedroom", 1)):
            c = np.concatenate([s[1][st] for s in seen]).astype(float) / 255
            c = (c * c * 4).reshape(-1, 3, 3)[ok][o]
            e, t = np.array(T.VIEWS[name][0]), np.array(T.VIEWS[name][1])
            F = (t - e) / np.linalg.norm(t - e)
            R = np.cross(F, [0, 0, 1.0]); R /= np.linalg.norm(R)
            im = view(640, 360, e, F, R, np.cross(R, F), math.tan(math.radians(34)), A, B - A, C - A, lo, hi, N, c) * 2.2
            im = np.clip(im * (2.51 * im + .03) / (im * (2.43 * im + .59) + .14), 0, 1) ** (1 / 2.2)
            ims.append(Image.fromarray((im * 255).astype(np.uint8)))
        sh = Image.new("RGB", (1920, 1080))
        for i, im in enumerate(ims):
            sh.paste(im, (i % 3 * 640, i // 3 * 360))
        sh.save(sys.argv[2], quality=90)


if __name__ == "__main__":
    if "--quick" in sys.argv:                                       # everything except the slow light bake
        moving_things(sys.argv[1])
        level(sys.argv[1])
    else:
        main()
