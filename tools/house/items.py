"""Things you pick up or undo: keys, bolt cutter, polaroids, the chain on the front door."""
import math

from geo import Geo, rot_x, rot_z
from props import B, tube


def key(m, bow):
    g = Geo("key")
    g.lathe([(.011, -.002), (.017, -.002), (.017, .002), (.011, .002), (.011, -.002)], (-.035, 0, .003), m, seg=18)
    B(g, -.02, .04, -.0028, .0028, .001, .005, m)
    for x, d in ((.026, .012), (.034, .009)):
        B(g, x - .003, x + .003, -d, 0, .001, .005, m)
    g.box((-.075, .004, .003), (.045, .022, .003), bow, R=rot_z(12))
    return g


def bolt_cutter():
    g = Geo("bolt_cutter")
    for s in (-1, 1):
        tube(g, [(-.3, s * .075, .02), (-.05, s * .035, .02), (.05, s * .014, .02)], .011, "gas_red")
        tube(g, [(-.33, s * .08, .02), (-.2, s * .06, .02)], .015, "rubber")
        B(g, .045, .13, min(s * .002, s * .03), max(s * .002, s * .03), .008, .032, "steel_worn")
    g.cyl((.07, 0, .003), (.07, 0, .037), .011, "steel_worn", seg=12)
    return g


def polaroid(m):
    g = Geo("polaroid")
    g.box((0, 0, .002), (.088, .107, .002), "paper_white")
    g.box((0, .009, .0032), (.076, .076, .0008), m)
    return g


def chain():
    """Three loops of chain and a padlock through the door's pull handle."""
    g = Geo("door_chain")
    n = 26
    for r in range(2):
        for k in range(n):
            t = k / (n - 1)
            x, z = -.4 + .8 * t, 1.06 + r * .07 - .11 * math.sin(math.pi * t) + .02 * r
            l = Geo("link")
            l.lathe([(.011, -.0035), (.018, -.0035), (.018, .0035), (.011, .0035), (.011, -.0035)], (0, 0, 0), "steel_worn", seg=8)
            g.merge(l, R=rot_x(90 if k % 2 else 25), T=(x, .02 + r * .012, z))
    B(g, -.03, .03, .012, .05, .86, .93, "brass_dull")
    tube(g, [(-.018, .03, .93), (-.018, .03, .965), (.018, .03, .965), (.018, .03, .93)], .005, "steel_worn")
    return g


def build():
    return {"item_store_key": key("brass_dull", "tally_red"), "item_grille_key": key("steel_worn", "cushion_mustard"), "item_bolt_cutter": bolt_cutter(),
            "item_polaroid_a": polaroid("photo_a"), "item_polaroid_b": polaroid("photo_b"), "item_polaroid_c": polaroid("photo_c"), "door_chain": chain()}
