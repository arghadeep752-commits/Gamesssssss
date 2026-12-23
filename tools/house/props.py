"""Furniture and props of the filming house, modelled in code (numpy only).  make(kind) -> Geo
Own frame: x across, front = -y, z up, origin on the floor at the centre of layout.FOOT."""
import math
import os
import sys

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "../common"))
from geo import Geo, rot_x, rot_y, rot_z  # noqa: E402


def B(g, x0, x1, y0, y1, z0, z1, m, R=None):
    g.box(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0), m, R=R)


def tube(g, pts, r, m, seg=8):
    for a, b in zip(pts[:-1], pts[1:]):
        g.cyl(a, b, r, m, seg=seg)


def soft(g, c, s, r, m, R=None, n=5, puff=0.0):
    """Rounded box: cushions, mattresses, sacks. puff swells the big faces."""
    c, h = np.asarray(c, float), np.asarray(s, float) / 2
    R = np.eye(3) if R is None else R
    r = min(r, h.min() * 0.98)
    t = np.linspace(-1, 1, n + 1)
    for ax in range(3):
        u, v = (ax + 1) % 3, (ax + 2) % 3
        for sg in (-1, 1):
            idx = {}
            for i, a in enumerate(t):
                for j, b in enumerate(t):
                    p = np.zeros(3)
                    p[ax], p[u], p[v] = sg, math.copysign(abs(a) ** 0.7, a), math.copysign(abs(b) ** 0.7, b)
                    q = p * h
                    k = np.clip(q, -(h - r), h - r)
                    d = q - k
                    q = k + d / max(np.linalg.norm(d), 1e-9) * r
                    q[ax] += sg * puff * (1 - a * a) * (1 - b * b)
                    idx[i, j] = g.vert(c + R @ q)
            for i in range(n):
                for j in range(n):
                    f = [idx[i, j], idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1]]
                    g.face(f if sg > 0 else f[::-1], m)


def cloth(g, x0, x1, y, z0, z1, m, waves=6, amp=0.03, n=48, foot=0.0):
    """A hanging cloth facing -y, seen from both sides; foot = how far it runs out over the floor."""
    rows = [(z1, 0.0, 0.3), ((z0 + z1) / 2, 0.0, 0.8), (z0 + 0.02, 0.0, 1.0)] + ([(z0 + 0.012, foot, 0.4)] if foot else [])
    V = [[(x0 + (x1 - x0) * i / n, y - out + amp * k * math.sin(i / n * waves * 2 * math.pi) * (0 if out else 1), z) for i in range(n + 1)] for z, out, k in rows]
    for a, b in zip(V[:-1], V[1:]):
        for i in range(n):
            g.quad(b[i], b[i + 1], a[i + 1], a[i], m)
            e = 0.004
            g.quad(*[(p[0], p[1] + e, p[2]) for p in (b[i + 1], b[i], a[i], a[i + 1])], m)


def legs(g, w, d, h, t, m, z=0.0):
    for sx in (-1, 1):
        for sy in (-1, 1):
            B(g, sx * (w / 2 - t / 2) - t / 2, sx * (w / 2 - t / 2) + t / 2, sy * (d / 2 - t / 2) - t / 2, sy * (d / 2 - t / 2) + t / 2, z, h, m)


def shelves(g, w, d, h, zs, m, t=0.035):
    legs(g, w, d, h, t, m)
    for z in zs:
        B(g, -w / 2, w / 2, -d / 2, d / 2, z - 0.012, z + 0.012, m)


def pot(g, x, y, z, r, h, m="steel_worn", lid=True):
    g.lathe([(0, z), (r * .9, z), (r, z + h * .15), (r, z + h), (r * 1.06, z + h + .006)] + ([(r * .6, z + h + .03), (.012, z + h + .036), (.012, z + h + .06), (0, z + h + .06)] if lid else []), (x, y, 0), m, seg=20)


def plastic_chair(g=None, z=0.0, m="plastic_white"):
    g = Geo("c") if g is None else g
    for sx in (-1, 1):
        g.cyl((sx * .24, -.23, z), (sx * .2, -.19, z + .42), .019, m, seg=8, r1=.025)
        g.cyl((sx * .23, .24, z), (sx * .2, .19, z + .44), .019, m, seg=8, r1=.025)
        tube(g, [(sx * .22, -.2, z + .42), (sx * .24, -.2, z + .62), (sx * .24, .16, z + .64), (sx * .2, .21, z + .6)], .02, m)
        g.cyl((sx * .19, .19, z + .42), (sx * .17, .245, z + .82), .02, m, seg=8)
    soft(g, (0, 0, z + .43), (.44, .43, .035), .016, m, n=3)
    for k in range(-2, 3):
        B(g, k * .066 - .021, k * .066 + .021, .212, .226, z + .46, z + .8, m, R=rot_x(-7))
    tube(g, [(-.17, .245, z + .82), (0, .255, z + .845), (.17, .245, z + .82)], .022, m)
    return g


def P_plastic_chairs(g):
    for k in range(4):
        plastic_chair(g, k * .11)


def P_pod_chair(g):
    legs(g, .62, .6, .3, .04, "rail_wood")
    for sx in (-1, 1):
        tube(g, [(sx * .31, -.3, .0), (sx * .32, -.31, .56), (sx * .32, .2, .6), (sx * .27, .32, .84)], .02, "cane")
        for k in range(5):
            g.cyl((sx * .315, -.24 + k * .11, .3), (sx * .32, -.24 + k * .11, .575), .007, "cane", seg=6)
    for k in range(9):
        g.cyl((-.24 + k * .06, .25, .32), (-.24 + k * .06, .33, .84), .008, "cane", seg=6)
    tube(g, [(-.28, .32, .84), (0, .34, .87), (.28, .32, .84)], .02, "cane")
    B(g, -.31, .31, -.3, .28, .28, .31, "cane")
    soft(g, (0, -.02, .37), (.58, .55, .12), .055, "cushion_mustard", puff=.02)
    soft(g, (0, .21, .62), (.54, .13, .42), .06, "cushion_mustard", R=rot_x(-9), puff=.025)


def P_pod_table(g):
    g.cyl((0, 0, .47), (0, 0, .5), .22, "rail_wood", seg=28)
    for k in range(3):
        a = k * 2.094
        g.cyl((.17 * math.cos(a), .17 * math.sin(a), 0), (.08 * math.cos(a), .08 * math.sin(a), .47), .014, "rail_wood", seg=8)
    g.cyl((.06, .04, .5), (.06, .04, .515), .05, "plastic_black", seg=18)                    # desk microphone
    g.cyl((.06, .04, .515), (.06, .04, .64), .008, "steel_worn")
    g.lathe([(0, .63), (.026, .64), (.03, .7), (.03, .76), (.02, .79), (0, .8)], (.06, .04, 0), "mic_mesh", seg=16)
    g.lathe([(0, .5), (.035, .5), (.038, .59), (.032, .59), (.03, .51)], (-.1, -.06, 0), "enamel_white", seg=16)


def P_floor_lamp(g):
    g.cyl((0, 0, 0), (0, 0, .03), .15, "plastic_black", seg=24)
    g.cyl((0, 0, .03), (0, 0, 1.36), .011, "brass_dull")
    g.lathe([(.17, 1.3), (.115, 1.58)], (0, 0, 0), "lampshade", seg=24)
    g.lathe([(.113, 1.58), (.168, 1.3)], (0, 0, 0), "lampshade", seg=24)
    g.lathe([(0, 1.36), (.03, 1.39), (.03, 1.43), (0, 1.46)], (0, 0, 0), "glow_warm", seg=12)


def P_tripod_cam(g):
    for k in range(3):
        a = k * 2.0944 + math.pi / 2
        c, s = math.cos(a), math.sin(a)
        g.cyl((.05 * c, .05 * s, 1.0), (.14 * c, .14 * s, .56), .015, "plastic_black", seg=8)
        g.cyl((.14 * c, .14 * s, .58), (.25 * c, .25 * s, .02), .01, "steel_worn", seg=8)
        g.cyl((.05 * c, .05 * s, .62), (.13 * c, .13 * s, .6), .005, "plastic_black", seg=6)
        g.lathe([(0, 0), (.017, .004), (.015, .03), (0, .034)], (.25 * c, .25 * s, 0), "rubber", seg=8)
    g.cyl((0, 0, .6), (0, 0, 1.24), .013, "steel_worn", seg=10)
    B(g, -.035, .035, -.05, .05, 1.24, 1.275, "plastic_black")
    g.cyl((0, .05, 1.255), (.07, .3, 1.16), .008, "plastic_black", seg=8)
    B(g, -.07, .07, -.045, .035, 1.275, 1.375, "camera_body")
    B(g, .03, .072, -.062, -.04, 1.28, 1.365, "rubber")
    B(g, -.03, .03, -.03, .02, 1.375, 1.4, "camera_body")
    ry = rot_x(90)
    g.lathe([(.036, .04), (.036, .09), (.04, .095), (.04, .15), (.034, .15), (.03, .135), (0, .135)], (-.012, 0, 1.324), "plastic_black", seg=20, axis=ry)
    g.lathe([(.029, .137), (0, .142)], (-.012, 0, 1.324), "lens_glass", seg=20, axis=ry)
    B(g, -.062, -.05, -.049, -.044, 1.352, 1.364, "led_red")
    B(g, -.155, -.075, .02, .032, 1.285, 1.36, "plastic_black")
    B(g, -.15, -.08, .031, .034, 1.29, 1.355, "screen_blue")
    B(g, -.012, .012, -.12, .06, 1.42, 1.445, "mic_foam")


def P_boxes(g, seed=4):
    rng = np.random.default_rng(seed)
    for x, y, z, w, d, h in ((-.22, .02, 0, .42, .5, .38), (.24, 0, 0, .4, .46, .44), (-.18, .04, .38, .36, .42, .3), (.25, .02, .44, .3, .34, .24)):
        R = rot_z(rng.uniform(-7, 7))
        g.box((x, y, z + h / 2), (w, d, h), "cardboard", R=R)
        g.box((x, y, z + h / 2), (w + .003, .05, h + .003), "packing_tape", R=R)


def P_tv_stand(g):
    legs(g, .96, .38, .12, .04, "rail_wood")
    B(g, -.5, .5, -.2, .2, .12, .5, "sunmica_wood")
    B(g, -.47, -.01, -.208, -.2, .15, .47, "rail_wood")
    B(g, .01, .47, -.208, -.2, .15, .47, "rail_wood")
    B(g, -.3, .3, -.17, .06, .52, .98, "tv_shell")
    B(g, -.2, .2, .06, .2, .56, .9, "tv_shell")
    soft(g, (-.05, -.168, .76), (.44, .04, .36), .02, "crt_glass", puff=.012)
    for k in range(3):
        g.cyl((.24, -.185, .64 + k * .05), (.24, -.17, .64 + k * .05), .014, "bakelite_black", seg=12)
    tube(g, [(0, .02, .98), (-.22, .06, 1.35)], .003, "steel_worn")
    tube(g, [(0, .02, .98), (.2, .06, 1.32)], .003, "steel_worn")


def P_counter(g):
    B(g, -1.8, 1.8, -.3, .3, .8, .86, "granite_black")
    for x in (-1.77, -.62, .55, 1.77):
        B(g, x - .05, x + .05, -.27, .3, 0, .8, "tile_white")
    B(g, -1.8, 1.8, .25, .3, .08, .8, "bare_plaster")
    B(g, -1.72, .5, -.24, .25, .38, .41, "cement")
    for x, r, h in ((-1.5, .13, .2), (-1.15, .1, .16), (-.85, .11, .26), (-.35, .15, .14), (.15, .12, .22)):
        pot(g, x, 0, .41, r, h)
    for x, r, h in ((-1.45, .15, .28), (-1.0, .14, .2), (-.2, .16, .3)):
        pot(g, x, .02, 0, r, h, "aluminium_old")
    B(g, .75, 1.4, -.2, .2, .862, .866, "steel_worn")                                        # sink and tap
    B(g, .8, 1.35, -.16, .16, .867, .869, "sink_dark")
    tube(g, [(1.08, .26, .86), (1.08, .26, 1.12), (1.08, .08, 1.12), (1.08, .08, 1.06)], .011, "steel_worn")
    B(g, -.75, -.05, -.2, .2, .885, .94, "steel_worn")                                       # two-burner stove
    for x in (-.57, -.23):
        g.cyl((x, 0, .94), (x, 0, .965), .045, "brass_dull", seg=18)
        for k in range(4):
            a = k * 1.571 + .78
            tube(g, [(x + .13 * math.cos(a), .13 * math.sin(a), .94), (x + .1 * math.cos(a), .1 * math.sin(a), .985), (x + .05 * math.cos(a), .05 * math.sin(a), .985)], .005, "grille_iron", 6)
        g.cyl((x, -.215, .91), (x, -.2, .91), .02, "bakelite_black", seg=12)
    pot(g, -.57, 0, .985, .12, .17, "aluminium_old")                                         # pressure cooker
    g.cyl((-.57, -.12, 1.13), (-.57, -.32, 1.14), .014, "bakelite_black", seg=8)
    B(g, -1.6, -1.2, -.2, .06, .86, .88, "rail_wood")


def P_fridge(g):
    B(g, -.29, .29, -.24, .32, .06, 1.46, "enamel_cream")
    soft(g, (0, .04, 1.46), (.58, .56, .08), .035, "enamel_cream", n=4)
    soft(g, (0, -.275, .76), (.58, .07, 1.38), .03, "enamel_cream", n=6)
    B(g, .19, .215, -.345, -.325, .8, 1.12, "steel_worn")
    B(g, .19, .215, -.33, -.3, .8, .83, "steel_worn")
    B(g, .19, .215, -.33, -.3, 1.09, 1.12, "steel_worn")
    for x, z, w, h, m in ((-.14, 1.2, .1, .13, "paper_white"), (.02, 1.27, .07, .07, "cushion_mustard"), (-.05, 1.06, .09, .06, "tally_red")):
        B(g, x - w / 2, x + w / 2, -.3125, -.31, z, z + h, m)
    legs(g, .54, .5, .06, .04, "plastic_black")


def P_mukbang_table(g):
    legs(g, 1.1, .6, .72, .045, "rail_wood")
    B(g, -.6, .6, -.35, .35, .72, .745, "cloth_check")
    for y in (-.352, .352):
        cloth(g, -.6, .6, y, .5, .745, "cloth_check", 5, .008, 30)
    for x, y, r in ((-.36, -.08, .15), (.02, -.02, .19), (.4, -.06, .14)):
        g.lathe([(0, .75), (r * .8, .75), (r, .775), (r * .97, .778), (r * .78, .756), (0, .756)], (x, y, 0), "steel_worn", seg=26)
    rng = np.random.default_rng(8)
    for x, y, m, n in ((-.36, -.08, "food_rice", 26), (.02, -.02, "food_curry", 34), (.4, -.06, "food_fried", 22)):
        for k in range(n):
            a, q = rng.uniform(0, 6.28), rng.uniform(0, .1)
            soft(g, (x + q * math.cos(a), y + q * math.sin(a), .775 + (.1 - q) * rng.uniform(.1, .8)), (.045, .04, .035), .016, m, R=rot_z(rng.uniform(0, 90)), n=2)
    g.lathe([(0, .745), (.04, .745), (.042, .93), (.018, .99), (.018, 1.03), (0, 1.03)], (.22, .22, 0), "bottle_dark", seg=16)
    g.cyl((-.12, -.27, .745), (-.12, -.27, .87), .006, "steel_worn")
    g.lathe([(0, .86), (.022, .87), (.024, .95), (0, .97)], (-.12, -.27, 0), "mic_foam", seg=12)


def P_steel_shelf(g):
    shelves(g, .9, .35, 1.7, (.12, .5, .88, 1.26, 1.66), "steel_worn", .03)
    rng = np.random.default_rng(2)
    for z in (.512, .892, 1.272):
        x = -.36
        while x < .36:
            r = rng.uniform(.05, .085)
            if not (.88 < z < .9 and abs(x) < .16):
                pot(g, x, rng.uniform(-.04, .06), z, r, rng.uniform(.12, .24), rng.choice(["steel_worn", "plastic_red", "steel_worn", "aluminium_old"]))
            x += .2


def P_gas_cylinder(g):
    g.lathe([(.11, 0), (.12, .03), (.15, .09), (.16, .16), (.16, .4), (.13, .48), (.05, .52), (.03, .52), (.03, .56), (0, .56)], (0, 0, 0), "gas_red", seg=26)
    for k in range(3):
        a = k * 2.094
        g.cyl((.09 * math.cos(a), .09 * math.sin(a), .48), (.09 * math.cos(a), .09 * math.sin(a), .6), .008, "gas_red")
    g.lathe([(.095, .59), (.105, .6), (.095, .615), (.085, .6), (.095, .59)], (0, 0, 0), "gas_red", seg=24)


def P_shoe_rack(g):
    legs(g, .8, .3, .6, .022, "grille_iron")
    rng = np.random.default_rng(6)
    for z in (.12, .35, .585):
        for y in (-.1, -.03, .04, .11):
            g.cyl((-.39, y, z), (.39, y, z), .006, "grille_iron", seg=6)
        if z < .5:
            for x in (-.27, -.02, .24):
                m = rng.choice(["rubber", "leather_brown", "plastic_blue"])
                for s in (-.05, .05):
                    soft(g, (x + s, 0, z + .02), (.085, .25, .025), .012, m, n=3)
                    tube(g, [(x + s - .035, -.02, z + .03), (x + s, -.07, z + .06), (x + s + .035, -.02, z + .03)], .006, m, 6)


def P_almirah(g):
    B(g, -.45, .45, -.22, .25, .1, 1.93, "almirah_steel")
    B(g, -.46, .46, -.235, .25, 1.9, 1.95, "almirah_steel")
    legs(g, .86, .44, .1, .05, "almirah_steel")
    for s in (-1, 1):
        B(g, min(s * .006, s * .44), max(s * .006, s * .44), -.235, -.22, .13, 1.88, "almirah_steel")
        for z in (.2, 1.72):
            for k in range(4):
                B(g, s * .22 - .1, s * .22 + .1, -.238, -.235, z + k * .025, z + k * .025 + .008, "bakelite_black")
    B(g, .07, .39, -.24, -.236, .62, 1.6, "mirror_old")
    B(g, -.075, -.045, -.262, -.235, .98, 1.16, "steel_worn")
    g.cyl((-.06, -.27, 1.07), (-.06, -.235, 1.07), .018, "steel_worn", seg=12)


def P_meter_box(g):
    B(g, -.2, .2, -.06, .06, 0, .5, "rail_wood")
    B(g, -.13, .02, -.1, -.06, .24, .44, "bakelite_black")
    B(g, -.11, 0, -.103, -.1, .33, .41, "paper_white")
    for k in range(3):
        B(g, .06, .15, -.085, -.06, .1 + k * .12, .19 + k * .12, "enamel_white")
    tube(g, [(-.05, -.07, .24), (-.05, -.075, .1), (.1, -.075, .06)], .006, "wire_red", 6)


def P_prop_case(g):
    B(g, -.34, .34, -.24, .24, .01, .44, "case_black")
    for z in (.02, .3, .43):
        B(g, -.35, .35, -.25, .25, z - .01, z + .01, "aluminium_old")
    for sx in (-1, 1):
        for sy in (-1, 1):
            B(g, sx * .34 - .012, sx * .34 + .012, sy * .24 - .012, sy * .24 + .012, .01, .44, "aluminium_old")
        B(g, sx * .2 - .03, sx * .2 + .03, -.262, -.25, .26, .34, "steel_worn")
    B(g, -.06, .06, -.266, -.25, .27, .33, "steel_worn")
    for k in range(3):
        g.cyl((-.032 + k * .032 - .011, -.264, .3), (-.032 + k * .032 + .011, -.264, .3), .014, "enamel_white", seg=14)


def P_costume_rail(g):
    for s in (-1, 1):
        B(g, s * .72 - .015, s * .72 + .015, -.24, .24, .03, .06, "steel_worn")
        g.cyl((s * .72, 0, .05), (s * .72, 0, 1.56), .014, "steel_worn", seg=10)
    g.cyl((-.74, 0, 1.56), (.74, 0, 1.56), .014, "steel_worn", seg=10)
    rng = np.random.default_rng(9)
    for k, m in enumerate(("cushion_mustard", "cloth_black", "cloth_teal", "tally_red", "cloth_white", "cloth_black", "cloth_check", "cloth_teal", "cushion_mustard")):
        x, ln = -.6 + k * .15, rng.uniform(.62, 1.05)
        g.cyl((x, 0, 1.54), (x, 0, 1.48), .003, "steel_worn", seg=6)
        soft(g, (x, 0, 1.46 - ln / 2), (.05, .42, ln), .024, m, n=4, R=rot_z(rng.uniform(-10, 10)))


def P_banner_rolls(g):
    g.lathe([(.13, 0), (.17, .42), (.16, .42), (.12, .02), (0, .02)], (0, 0, 0), "plastic_blue", seg=22)
    for x, y, r, h, m in ((-.05, .03, .045, 1.5, "paper_white"), (.06, -.02, .035, 1.35, "cushion_mustard"), (.02, .08, .04, 1.58, "cloth_teal"), (-.04, -.07, .03, 1.2, "tally_red")):
        g.cyl((x * .6, y * .6, .03), (x * 2, y * 2, h), r, m, seg=16)


def P_mannequin(g):
    g.cyl((0, 0, 0), (0, 0, .025), .16, "steel_worn", seg=24)
    g.cyl((0, 0, .02), (0, 0, .85), .013, "steel_worn")
    R = np.diag([1.0, .62, 1.0])
    g.lathe([(0, .82), (.13, .84), (.165, .95), (.13, 1.12), (.16, 1.3), (.185, 1.42), (.15, 1.49), (.06, 1.53), (.045, 1.6), (0, 1.61)], (0, 0, 0), "mannequin_skin", seg=28, axis=R)
    g.lathe([(0, 1.58), (.05, 1.6), (.078, 1.68), (.075, 1.76), (.045, 1.82), (0, 1.83)], (0, 0, 0), "mannequin_skin", seg=22)


def P_work_table(g):
    B(g, -.7, .7, -.3, .3, .72, .75, "plywood")
    for s in (-1, 1):
        for y in (-.25, .25):
            g.cyl((s * .55, y, 0), (s * .55, y * .3, .72), .018, "rail_wood", seg=6)
        B(g, s * .55 - .012, s * .55 + .012, -.2, .2, .3, .34, "rail_wood")
    g.lathe([(0, .75), (.035, .75), (.035, .87), (.01, .92), (0, .93)], (-.5, .1, 0), "enamel_white", seg=14)
    B(g, .05, .42, -.18, .1, .75, .757, "cardboard")
    B(g, .12, .36, -.12, .06, .757, .762, "paper_white")
    g.lathe([(0, .75), (.05, .752), (.085, .84), (.08, .95), (.04, 1.0), (0, 1.01)], (-.22, .1, 0), "foam_grey", seg=18)
    g.lathe([(0, .75), (.05, .75), (.05, .78), (.025, .78), (.025, .752)], (.55, .15, 0), "packing_tape", seg=20)


def P_steel_rack(g):
    shelves(g, 1.6, .45, 1.8, (.12, .52, .92, 1.34, 1.76), "steel_worn")
    rng = np.random.default_rng(12)
    for z in (.132, .532, 1.352):
        x = -.68
        while x < .5:
            w = rng.uniform(.22, .4)
            B(g, x, x + w, -.17, .17, z, z + rng.uniform(.16, .3), rng.choice(["cardboard", "cardboard", "plastic_blue", "case_black"]))
            x += w + rng.uniform(.03, .12)
    for k in range(4):
        g.lathe([(.09, .935 + k * .022), (.11, .945 + k * .022), (.09, .955 + k * .022), (.07, .945 + k * .022), (.09, .935 + k * .022)], (.5, 0, 0), "rubber", seg=20)


def P_sacks(g):
    soft(g, (-.17, 0, .11), (.44, .56, .22), .1, "jute", R=rot_z(6), puff=.02)
    soft(g, (.22, .02, .1), (.38, .5, .2), .09, "jute", R=rot_z(-9), puff=.02)
    soft(g, (.02, .02, .31), (.46, .52, .2), .095, "jute", R=rot_z(20), puff=.02)


def P_tool_shelf(g):
    shelves(g, 1.4, .4, 1.4, (.1, .5, .92, 1.36), "plywood", .045)
    for x, m in ((-.55, "plastic_red"), (-.38, "enamel_white"), (-.21, "plastic_blue"), (0, "aluminium_old")):
        pot(g, x, .02, .512, .07, .17, m, lid=False)
    B(g, .2, .6, -.12, .12, .512, .68, "gas_red")
    tube(g, [(.28, 0, .68), (.28, 0, .74), (.52, 0, .74), (.52, 0, .68)], .008, "steel_worn")
    B(g, -.6, -.1, -.1, .15, 1.372, 1.5, "cardboard")
    B(g, -.62, .1, -.15, .15, .112, .3, "cardboard")


def P_water_drum(g):
    g.lathe([(0, 0), (.25, 0), (.265, .04), (.265, .28), (.275, .3), (.265, .32), (.265, .58), (.275, .6), (.265, .62), (.265, .87), (.27, .9), (.25, .9), (.25, .8), (0, .8)], (0, 0, 0), "plastic_blue", seg=30)


def P_bed(g):
    B(g, -.7, .7, -1.0, .95, .16, .3, "rail_wood")
    legs(g, 1.38, 1.96, .3, .07, "rail_wood")
    B(g, -.7, .7, .95, 1.0, .1, 1.0, "rail_wood")
    B(g, -.7, .7, .935, .95, .5, .94, "sunmica_wood")
    soft(g, (0, -.03, .39), (1.36, 1.9, .18), .07, "sheet_white", n=8)
    soft(g, (0, -.38, .455), (1.42, 1.2, .13), .055, "quilt_teal", n=9, puff=.012)
    for x in (-.33, .33):
        soft(g, (x, .7, .54), (.56, .36, .15), .07, "sheet_white", R=rot_x(16), puff=.02)
    soft(g, (0, .5, .56), (.36, .32, .12), .06, "cushion_mustard", R=rot_x(28), puff=.02)
    for k in range(17):                                                                       # fairy lights on the headboard
        x = -.68 + k * .085
        z = 1.02 - .1 * abs(math.sin(k * math.pi / 8))
        g.lathe([(0, z - .012), (.009, z), (0, z + .012)], (x, .925, 0), "glow_warm", seg=6)
        if k:
            g.cyl((x - .085, .93, 1.02 - .1 * abs(math.sin((k - 1) * math.pi / 8))), (x, .93, z), .002, "wire_red", seg=4)


def P_bedside(g):
    B(g, -.2, .2, -.18, .2, .08, .5, "sunmica_wood")
    B(g, -.18, .18, -.19, -.18, .29, .47, "rail_wood")
    legs(g, .38, .36, .08, .03, "rail_wood")
    g.cyl((0, -.205, .38), (0, -.19, .38), .013, "brass_dull", seg=12)
    g.cyl((.09, .06, .56), (.09, .02, .56), .055, "gas_red", seg=22)
    g.cyl((.09, .021, .56), (.09, .018, .56), .046, "paper_white", seg=22)


def P_study_table(g):
    B(g, -.5, .5, -.27, .27, .72, .75, "sunmica_wood")
    legs(g, .96, .5, .72, .04, "rail_wood")
    B(g, .1, .46, -.26, .24, .56, .72, "sunmica_wood")
    g.cyl((.28, -.28, .64), (.28, -.26, .64), .012, "brass_dull", seg=10)
    for k, (w, m) in enumerate((("0.20", "cloth_teal"), ("0.18", "tally_red"), ("0.21", "cushion_mustard"), ("0.16", "paper_white"))):
        w = float(w)
        g.box((-.28, .08, .765 + k * .03), (w, .26, .028), m, R=rot_z(k * 5 - 6))


def P_wrapped_mattress(g):
    soft(g, (0, 0, .9), (.88, .2, 1.78), .06, "plastic_wrap", n=8, puff=.015)
    for z in (.45, 1.3):
        B(g, -.445, .445, -.112, .112, z, z + .05, "packing_tape")


def P_basin(g):
    g.lathe([(.11, 0), (.07, .2), (.08, .62), (.12, .68)], (0, .06, 0), "enamel_white", seg=22)
    g.lathe([(.12, .66), (.27, .76), (.29, .84), (.26, .845), (.2, .76), (.03, .72), (0, .72)], (0, .0, 0), "enamel_white", seg=30, axis=np.diag([1.0, .76, 1.0]))
    tube(g, [(0, .18, .82), (0, .18, .96), (0, .07, .95)], .011, "steel_worn")
    B(g, -.24, .24, .2, .215, 1.2, 1.85, "mirror_old")
    g.lathe([(.2, -.012), (.235, -.012), (.235, .012), (.2, .012), (.2, -.012)], (0, .17, 1.55), "glow_ring", seg=36, axis=rot_x(90))
    B(g, -.2, .2, .12, .2, 1.1, 1.12, "enamel_white")
    for x, m in ((-.12, "plastic_blue"), (0, "cushion_mustard"), (.1, "enamel_white")):
        g.cyl((x, .16, 1.12), (x, .16, 1.22), .018, m, seg=12)


def P_commode(g):
    g.lathe([(.12, 0), (.1, .15), (.17, .33), (.185, .38), (.15, .385), (.1, .25), (0, .22)], (0, -.09, 0), "enamel_white", seg=26, axis=np.diag([1.0, 1.25, 1.0]))
    soft(g, (0, -.09, .4), (.36, .44, .03), .014, "plastic_white", n=5)
    soft(g, (0, .24, .58), (.38, .17, .36), .03, "enamel_white", n=4)
    g.cyl((0, .24, .76), (0, .24, .775), .022, "steel_worn", seg=14)


def P_bucket(g):
    g.lathe([(0, 0), (.115, 0), (.155, .3), (.165, .31), (.15, .31), (.11, .02), (0, .02)], (0, 0, 0), "plastic_red", seg=26)
    g.lathe([(0, .27), (.05, .27), (.06, .38), (.054, .38), (.046, .28)], (.07, 0, 0), "plastic_blue", seg=16)
    tube(g, [(-.16, 0, .3), (-.13, .1, .24), (0, .165, .2), (.13, .1, .24), (.16, 0, .3)], .004, "steel_worn", 6)


def P_washing_machine(g):
    B(g, -.29, .29, -.29, .29, .03, .84, "enamel_white")
    soft(g, (0, 0, .85), (.58, .58, .06), .025, "enamel_white", n=4)
    B(g, -.29, .29, .16, .29, .87, .95, "plastic_blue")
    B(g, -.22, .22, -.24, .12, .878, .884, "plastic_wrap")
    for x in (-.18, -.05, .08):
        g.cyl((x, .15, .91), (x, .165, .91), .025, "enamel_white", seg=14)


def P_old_sofa(g):
    B(g, -.73, .73, -.3, .32, .1, .28, "rexine_brown")
    legs(g, 1.4, .6, .1, .05, "rail_wood")
    for x in (-.31, .31):
        soft(g, (x, -.06, .36), (.6, .56, .16), .06, "rexine_brown", puff=.015)
        soft(g, (x, .25, .6), (.6, .16, .42), .07, "rexine_brown", R=rot_x(-8), puff=.02)
    for s in (-1, 1):
        soft(g, (s * .68, 0, .4), (.13, .64, .46), .06, "rexine_brown", puff=.01)
    soft(g, (.2, -.1, .438), (.17, .1, .02), .009, "foam_yellow", R=rot_z(24), n=3)


def P_green_screen(g):
    for s in (-1, 1):
        g.cyl((s * 1.27, .03, 0), (s * 1.27, .03, 2.25), .014, "steel_worn", seg=10)
        for a in (.5, 2.6, 4.7):
            g.cyl((s * 1.27, .03, .35), (s * 1.27 + .24 * math.cos(a), .03 + .05 * math.sin(a), .01), .008, "steel_worn", seg=6)
    g.cyl((-1.3, .03, 2.25), (1.3, .03, 2.25), .016, "steel_worn", seg=10)
    cloth(g, -1.24, 1.24, .02, .02, 2.25, "chroma_green", 9, .022, 90, foot=.55)
    for k in range(9):
        B(g, -1.2 + k * .3 - .012, -1.2 + k * .3 + .012, .0, .05, 2.2, 2.29, "bakelite_black")


def P_softbox(g):
    for k in range(3):
        a = k * 2.0944 + .5
        g.cyl((0, 0, .5), (.25 * math.cos(a), .25 * math.sin(a), .01), .009, "plastic_black", seg=8)
        g.cyl((0, 0, .2), (.14 * math.cos(a), .14 * math.sin(a), .23), .005, "plastic_black", seg=6)
    g.cyl((0, 0, .2), (0, 0, 1.68), .012, "steel_worn", seg=10)
    h = Geo("h")
    h.lathe([(.05, .2), (.07, .1), (.3, -.1), (.31, -.12)], (0, 0, 0), "cloth_black", seg=8, axis=rot_x(-90) @ rot_z(22.5))
    h.lathe([(.31, -.12), (.3, -.1), (.07, .1), (.05, .2)], (0, 0, 0), "cloth_black", seg=8, axis=rot_x(-90) @ rot_z(22.5))
    h.lathe([(0, -.105), (.295, -.105)], (0, 0, 0), "glow_soft", seg=8, axis=rot_x(-90) @ rot_z(22.5))
    g.merge(h, R=rot_x(14), T=(0, 0, 1.72))


def P_flight_case(g):
    P_prop_case(g)
    for sx in (-1, 1):
        for sy in (-1, 1):
            g.cyl((sx * .3 - .012, sy * .18, .0), (sx * .3 + .012, sy * .18, .0), .03, "rubber", seg=14)
    g.transform(T=(0, 0, .03))
    B(g, -.25, .1, -.1, .15, .48, .53, "cloth_black")


def P_stool(g):
    soft(g, (0, 0, .47), (.33, .33, .06), .028, "rexine_brown", puff=.01)
    for k in range(4):
        a = k * 1.571 + .785
        g.cyl((.16 * math.cos(a), .16 * math.sin(a), 0), (.11 * math.cos(a), .11 * math.sin(a), .45), .011, "steel_worn")
    g.lathe([(.125, .2), (.135, .21), (.125, .22), (.125, .2)], (0, 0, 0), "steel_worn", seg=22)


def P_pc_desk(g):
    B(g, -.8, .8, -.35, .35, .72, .75, "sunmica_wood")
    for s in (-1, 1):
        B(g, s * .78 - .012, s * .78 + .012, -.33, .33, 0, .72, "sunmica_wood")
    B(g, -.76, .76, .28, .295, .3, .72, "sunmica_wood")
    for x, a, m in ((-.3, 10, "screen_edit"), (.32, -12, "screen_chat")):
        h = Geo("mon")
        B(h, -.29, .29, -.012, .02, .13, .48, "plastic_black")
        B(h, -.278, .278, -.0145, -.012, .145, .468, m)
        B(h, -.02, .02, .02, .04, .02, .3, "plastic_black")
        B(h, -.11, .11, -.06, .09, 0, .012, "plastic_black")
        g.merge(h, R=rot_z(a), T=(x, .13, .75))
    B(g, -.32, .1, -.22, -.08, .75, .768, "plastic_black")
    for r in range(4):
        for k in range(13):
            B(g, -.31 + k * .031, -.285 + k * .031, -.21 + r * .031, -.186 + r * .031, .768, .775, "key_grey")
    soft(g, (.2, -.15, .765), (.055, .1, .03), .014, "plastic_black", n=3)
    B(g, .5, .7, -.25, .22, .02, .46, "case_black")
    B(g, .52, .68, -.254, -.25, .3, .32, "led_red")
    g.lathe([(0, .75), (.035, .75), (.038, .84), (.032, .84), (.03, .76)], (.56, -.18, 0), "enamel_white", seg=16)
    rng = np.random.default_rng(5)
    for k in range(5):
        x = rng.uniform(-.4, .5)
        tube(g, [(x, .26, .75), (x + .05, .32, .5), (x + rng.uniform(-.2, .2), .25, .2), (x + rng.uniform(-.3, .3), .2, .01), (rng.uniform(-.5, .4), -.05, .008)], .004, "rubber", 6)


def P_office_chair(g):
    for k in range(5):
        a = k * 1.2566
        g.cyl((0, 0, .11), (.25 * math.cos(a), .25 * math.sin(a), .07), .016, "plastic_black", seg=8)
        g.cyl((.25 * math.cos(a) - .012, .25 * math.sin(a), .028), (.25 * math.cos(a) + .012, .25 * math.sin(a), .028), .028, "rubber", seg=12)
    g.cyl((0, 0, .1), (0, 0, .44), .022, "steel_worn", seg=12)
    soft(g, (0, 0, .48), (.48, .46, .08), .038, "cloth_black", puff=.012)
    B(g, -.03, .03, .2, .23, .46, .66, "plastic_black")
    soft(g, (0, .23, .8), (.43, .06, .42), .028, "cloth_black", puff=.01)
    for s in (-1, 1):
        tube(g, [(s * .24, .06, .48), (s * .27, .06, .66)], .012, "plastic_black")
        soft(g, (s * .27, .0, .67), (.05, .25, .025), .011, "plastic_black", n=3)


def P_polaroid_wall(g):
    rng = np.random.default_rng(21)
    B(g, -.6, .6, 0, .015, 0, .8, "cork")
    for k in range(18):
        x, z = -.5 + (k % 6) * .2 + rng.uniform(-.02, .02), .14 + (k // 6) * .25 + rng.uniform(-.02, .02)
        R = rot_y(rng.uniform(-9, 9))
        g.box((x, -.002, z), (.1, .003, .12), "paper_white", R=R)
        g.box((x, -.0045, z + .01), (.082, .002, .08), ["photo_a", "photo_b", "photo_c"][k % 3], R=R)
        g.cyl((x, -.012, z + .055), (x, -.003, z + .055), .005, "tally_red", seg=8)
    tube(g, [(-.5, -.01, .2), (-.08, -.01, .45), (.32, -.01, .7)], .0015, "wire_red", 4)


def P_calendar(g):
    B(g, -.15, .15, 0, .006, 0, .45, "paper_white")
    B(g, -.14, .14, -.002, 0, .27, .43, "photo_b")
    for r in range(5):
        for k in range(7):
            if r * 7 + k < 31:
                B(g, -.128 + k * .037, -.1 + k * .037, -.0015, 0, .21 - r * .042, .236 - r * .042, "tally_red" if r * 7 + k < 23 else "key_grey")
    B(g, -.15, .15, -.004, .008, .44, .455, "steel_worn")


def P_file_cabinet(g):
    B(g, -.22, .22, -.28, .3, .02, 1.1, "almirah_steel")
    for k in range(3):
        z = .06 + k * .35
        B(g, -.205, .205, -.296, -.28, z, z + .325, "almirah_steel")
        B(g, -.06, .06, -.315, -.296, z + .2, z + .215, "steel_worn")
        B(g, -.05, .05, -.299, -.296, z + .24, z + .285, "paper_white")


def P_floor_mattress(g):
    soft(g, (0, 0, .07), (.88, 1.76, .14), .06, "ticking_stripe", n=8)
    soft(g, (.02, .68, .18), (.5, .32, .11), .05, "sheet_grey", R=rot_z(8), puff=.015)
    soft(g, (.1, -.3, .165), (.66, .9, .07), .032, "quilt_teal", R=rot_z(-13), n=8, puff=.03)


def make(kind):
    g = Geo(kind)
    if kind == "plastic_chair":
        return plastic_chair(g)
    f = globals().get("P_" + kind)
    if f is None:
        return None
    f(g)
    return g


if __name__ == "__main__":
    import layout as L
    from colours import COL, EMIT
    tot, used = 0, set()
    for k, (w, d, h, _) in L.FOOT.items():
        g = make(k)
        if g is None:
            print("NOT MODELLED:", k)
            continue
        V, T, M = g.arrays()
        used |= set(M)
        tot += len(T) * sum(f[0] == k for f in L.FURNITURE)
        s = np.abs(V).max(0)
        if s[0] > w / 2 + .06 or (s[1] > d / 2 + .06 and k != "green_screen") or V[:, 2].max() > h + .2 or V[:, 2].min() < -.05:
            print("  size check %-16s %.2f x %.2f, height %.2f to %.2f (plan %.2f x %.2f x %.2f)" % (k, 2 * s[0], 2 * s[1], V[:, 2].min(), V[:, 2].max(), w, d, h))
    print("triangles of all placed furniture:", tot, "| materials without a colour:", sorted(m for m in used if m not in COL and m not in EMIT))
