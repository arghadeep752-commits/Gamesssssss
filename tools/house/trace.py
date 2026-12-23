"""A small path tracer (numba) to look at rooms in real light without Blender.  python3 trace.py OUT.jpg [room ...]"""
import os
import sys
import time

import numpy as np
from numba import njit, prange

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import arch  # noqa: E402
import layout as L  # noqa: E402
from colours import COL, EMIT  # noqa: E402
from geo import Geo, rot_z  # noqa: E402


def bvh(A, B, C):
    lo, hi = np.minimum(np.minimum(A, B), C), np.maximum(np.maximum(A, B), C)
    mid, order, nodes, todo = (lo + hi) / 2, np.arange(len(A)), [], [(0, len(A), -1, 0)]
    while todo:
        s, e, par, side = todo.pop()
        ix, me = order[s:e], len(nodes)
        nodes.append([lo[ix].min(0), hi[ix].max(0), -1, -1, s, e])
        if par >= 0:
            nodes[par][2 + side] = me
        if e - s > 4:
            ax = int(np.ptp(mid[ix], axis=0).argmax())
            order[s:e] = ix[np.argsort(mid[ix, ax], kind="stable")]
            m = (s + e) // 2
            todo += [(s, m, me, 0), (m, e, me, 1)]
    return order, np.array([n[0] for n in nodes]), np.array([n[1] for n in nodes]), np.array([n[2:] for n in nodes], np.int64)


@njit(fastmath=True, cache=True)
def hit(o, d, tmax, any_, A, E1, E2, lo, hi, N):
    st, sp, best, tri = np.empty(64, np.int64), 1, tmax, -1
    st[0] = 0
    iv3 = np.empty(3)
    for k in range(3):
        iv3[k] = 1.0 / (d[k] if abs(d[k]) > 1e-12 else 1e-12)
    while sp:
        sp -= 1
        n = st[sp]
        t0, t1 = 0.0, best
        for k in range(3):
            a, b = (lo[n, k] - o[k]) * iv3[k], (hi[n, k] - o[k]) * iv3[k]
            t0, t1 = max(t0, min(a, b)), min(t1, max(a, b))
        if t0 > t1:
            continue
        if N[n, 0] >= 0:
            st[sp], st[sp + 1] = N[n, 0], N[n, 1]
            sp += 2
            continue
        for i in range(N[n, 2], N[n, 3]):
            e1, e2 = E1[i], E2[i]
            px, py, pz = d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]
            det = e1[0] * px + e1[1] * py + e1[2] * pz
            if abs(det) < 1e-12:
                continue
            tx, ty, tz = o[0] - A[i, 0], o[1] - A[i, 1], o[2] - A[i, 2]
            u = (tx * px + ty * py + tz * pz) / det
            if u < 0 or u > 1:
                continue
            qx, qy, qz = ty * e1[2] - tz * e1[1], tz * e1[0] - tx * e1[2], tx * e1[1] - ty * e1[0]
            v = (d[0] * qx + d[1] * qy + d[2] * qz) / det
            if v < 0 or u + v > 1:
                continue
            t = (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det
            if 1e-4 < t < best:
                best, tri = t, i
                if any_:
                    return best, tri
    return best, tri


@njit(parallel=True, fastmath=True, cache=True)
def render(w, h, spp, eye, F, R, Up, fov, A, E1, E2, Nn, col, em, lo, hi, N, LP, LR, LC):
    out = np.zeros((h, w, 3))
    for y in prange(h):
        np.random.seed(y * 7919 + 1)
        for x in range(w):
            acc = np.zeros(3)
            for _ in range(spp):
                sx, sy = ((x + np.random.rand()) / w * 2 - 1) * fov * w / h, (1 - (y + np.random.rand()) / h * 2) * fov
                d = F + R * sx + Up * sy
                d /= np.sqrt((d * d).sum())
                o, thr = eye.copy(), np.ones(3)
                for bounce in range(4):
                    t, i = hit(o, d, 1e9, False, A, E1, E2, lo, hi, N)
                    if i < 0:
                        acc[0] += thr[0] * 0.004
                        acc[1] += thr[1] * 0.006
                        acc[2] += thr[2] * 0.012
                        break
                    if em[i, 0] > 0:
                        if bounce == 0:
                            acc += thr * em[i]
                        break
                    n = Nn[i] if (Nn[i] * d).sum() < 0 else -Nn[i]
                    p = o + d * t + n * 1e-3
                    thr = thr * col[i]
                    k = np.random.randint(len(LP))
                    q = LP[k] + (np.random.rand(3) * 2 - 1) * LR[k]
                    l = q - p
                    r2 = (l * l).sum()
                    l /= np.sqrt(r2)
                    c = (n * l).sum()
                    if c > 0:
                        ts, j = hit(p, l, max(np.sqrt(r2) - LR[k] * 1.8 - 0.02, 0.01), True, A, E1, E2, lo, hi, N)
                        if j < 0:
                            acc += np.minimum(thr * LC[k] * (c * len(LP) / (12.566 * max(r2, 0.02))), 6.0)
                    a, z = 6.28318 * np.random.rand(), np.random.rand() * 2 - 1
                    s = np.sqrt(1 - z * z)
                    d = n.copy()
                    d[0] += s * np.cos(a)
                    d[1] += s * np.sin(a)
                    d[2] += z
                    d /= np.sqrt((d * d).sum()) + 1e-9
                    o = p
            out[y, x] = acc / spp
    return out


def scene(closed=True):
    rooms, moving = arch.build()
    g = Geo("all")
    for n, r in rooms.items():
        if n != "glass":
            g.merge(r)
    for n, (m, p) in moving.items():
        g.merge(m, T=p)
    try:
        import props
        make = props.make
    except (ImportError, AttributeError):
        make = None
    for k, x, y, z, yaw, rm, d in L.FURNITURE:
        q = make(k) if make else None
        if q is None:
            q, (w, dd, h, _) = Geo(k), L.FOOT[k]
            q.box((0, 0, h / 2), (w, dd, h), "set_piece" if d else "plain_piece")
        g.merge(q, R=rot_z(yaw), T=(x, y, z))
    V, T, M = g.arrays()
    miss = sorted({m for m in M if m not in COL and m not in EMIT})
    if miss:
        print("no colour for:", miss)
    A, B, C = V[T[:, 0]], V[T[:, 1]], V[T[:, 2]]
    ok = np.linalg.norm(np.cross(B - A, C - A), axis=1) > 1e-10
    A, B, C, c = A[ok], B[ok], C[ok], np.array([COL.get(m, (.5, 0, .5)) for m in M])[ok]
    em = np.array([EMIT.get(m, (0, 0, 0)) for m in M], float)[ok]
    o, lo, hi, N = bvh(A, B, C)
    A, E1, E2, c, em = A[o], (B - A)[o], (C - A)[o], c[o], em[o]
    n = np.cross(E1, E2)
    return A, E1, E2, n / np.linalg.norm(n, axis=1, keepdims=True), c, em, lo, hi, N


U = L.H1
VIEWS = {  # eye, target
    "hall": ((6.7, 8.3, 1.6), (5.6, 0.8, 1.1)), "drawing": ((7.7, 1.3, 1.6), (11.2, 4.0, 0.9)), "kitchen": ((7.6, 7.9, 1.6), (11.2, 6.6, 0.9)),
    "props": ((3.8, 0.9, 1.6), (0.8, 4.6, 0.9)), "store": ((3.7, 8.4, 1.6), (0.6, 6.2, 0.8)), "landing": ((6.5, 0.5, U + 1.6), (5.4, 7.5, U + 0.9)),
    "bedroom": ((3.8, 1.0, U + 1.6), (0.9, 4.4, U + 0.7)), "bath": ((3.8, 8.4, U + 1.6), (0.6, 6.4, U + 0.9)),
    "studio": ((7.7, 4.4, U + 1.6), (11.0, 1.9, U + 1.0)), "edit": ((7.6, 6.0, U + 1.6), (10.6, 8.4, U + 0.9)),
}

if __name__ == "__main__":
    from PIL import Image
    want = sys.argv[2:] or list(VIEWS)
    S = scene()
    P = np.array([l[1:4] for l in L.LIGHTS], float)
    Lr, Lc = np.array([l[4] for l in L.LIGHTS], float), np.array([np.array(l[6]) * l[5] for l in L.LIGHTS], float)
    print("triangles:", len(S[0]))
    W_, H_, ims = int(os.environ.get('RW', 640)), int(os.environ.get('RW', 640)) * 9 // 16, []
    for v in want:
        t0 = time.time()
        e, t = np.array(VIEWS[v][0]), np.array(VIEWS[v][1])
        F = (t - e) / np.linalg.norm(t - e)
        R = np.cross(F, [0, 0, 1.0])
        R /= np.linalg.norm(R)
        near = np.argsort(np.linalg.norm(P - e, axis=1))[:5]        # the lights that matter for this view
        im = render(W_, H_, int(os.environ.get("SPP", 48)), e, F, R, np.cross(R, F), np.tan(np.radians(34)), *S, P[near], Lr[near], Lc[near])
        im = np.clip(im * 2.2, 0, None)
        im = np.clip(im * (2.51 * im + .03) / (im * (2.43 * im + .59) + .14), 0, 1) ** (1 / 2.2)
        import cv2
        ims.append(Image.fromarray(cv2.fastNlMeansDenoisingColored((im * 255).astype(np.uint8), None, 7, 9, 5, 15)))
        print("%-8s %.1fs" % (v, time.time() - t0))
    n = 2 if len(ims) > 1 else 1
    s = Image.new("RGB", (W_ * n, H_ * ((len(ims) + n - 1) // n)))
    for i, im in enumerate(ims):
        s.paste(im, (i % n * W_, i // n * H_))
    s.save(sys.argv[1], quality=90)
