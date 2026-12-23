"""Real photo textures (CC0, Poly Haven) turned into neutral surface detail: the paint colour comes from the model, the
photo gives the brush marks, grain and wear. Large blotches are taken out so nothing repeats visibly.
  python3 photos.py OUT_DIR CREDITS.md"""
import io
import json
import os
import sys
import urllib.request

import numpy as np
from PIL import Image, ImageFilter

WANT = {  # kind: Poly Haven ids in order of preference, words to search for if none exists, strength
    "wallpaint": (["painted_plaster_wall", "white_plaster_02", "beige_wall_001"], ["plaster", "wall"], .55), "plaster": (["plaster_grey_04", "rough_plaster_broken", "white_plaster_rough_01"], ["plaster"], .9),
    "oxide": (["concrete_floor_painted", "polished_concrete_01", "concrete_floor_02"], ["concrete", "floor"], .7), "terrazzo": (["terrazzo_tiles", "granite_tile", "marble_mosaic_tiles"], ["terrazzo"], .9),
    "cement": (["concrete_floor_worn_001", "concrete_floor_02", "concrete_wall_008"], ["concrete"], .85), "tiles": (["white_tiles", "long_white_tiles", "square_tiles", "tiled_floor_001"], ["tiles"], .8),
    "wood": (["wood_table_001", "dark_wood", "wood_table_worn"], ["wood", "table"], .8), "metal": (["painted_metal_shutter", "green_metal_rust", "metal_plate"], ["metal", "painted"], .5),
    "cloth": (["fabric_pattern_07", "cotton_jersey", "denim_fabric", "rough_linen"], ["fabric"], .7), "card": (["cardboard", "paper_wall", "brown_mud_dry"], ["paper"], .45), "leather": (["fabric_leather_02", "brown_leather", "leather_red_02"], ["leather"], .7)}
API = "https://api.polyhaven.com/"


def get(u):
    return urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "evil-vlogger-build"}), timeout=60).read()


out, credits = sys.argv[1], ["# Photo textures", ""]
os.makedirs(out, exist_ok=True)
have = json.loads(get(API + "assets?t=textures"))
used, sheet = set(), []
for kind, (ids, words, k) in WANT.items():
    pool = [i for i in ids if i in have] + sorted((i for i, a in have.items() if all(w in " ".join([i] + a.get("tags", []) + a.get("categories", [])).lower() for w in words)), key=lambda i: -have[i].get("download_count", 0))
    for i in pool:
        if i in used:
            continue
        try:
            f = json.loads(get(API + "files/" + i))
            im = Image.open(io.BytesIO(get(next(f[c] for c in ("Diffuse", "diff", "Color") if c in f)["1k"]["jpg"]["url"]))).convert("RGB").resize((1024, 1024), Image.LANCZOS)
        except Exception as e:                                       # noqa: BLE001
            print("  skipped", i, e)
            continue
        a = (np.asarray(im, np.float32) / 255) ** 2.2
        big = np.asarray(Image.fromarray(np.tile((np.clip(a.mean(2), 0, 1) ** (1 / 2.2) * 255).astype(np.uint8), (3, 3))).filter(ImageFilter.GaussianBlur(110)), np.float32)[1024:2048, 1024:2048] / 255
        d = a.mean(2) / np.maximum(big ** 2.2, .01)
        tone = a / np.maximum(a.mean(2, keepdims=True), .01)
        tone = 1 + (tone / tone.mean((0, 1)) - 1) * .35              # a little of the photo's own colour variation
        d = 1 + (d / d.mean() - 1) * k
        res = np.clip(d[..., None] * tone * .5, 0, 1) ** (1 / 2.2)
        p = Image.fromarray((res * 255).astype(np.uint8))
        p.save(os.path.join(out, kind + ".jpg"), quality=90)
        used.add(i)
        sheet.append((kind, i, p))
        credits.append("- %s: \"%s\", Poly Haven, CC0, https://polyhaven.com/a/%s" % (kind, have[i].get("name", i), i))
        print(kind, "<-", i, "contrast %.3f" % float(d.std()))
        break
    else:
        print("NOTHING FOUND FOR", kind)
open(sys.argv[2], "w").write("\n".join(credits) + "\n")
s = Image.new("RGB", (4 * 300, 3 * 300))
for n, (_, _, p) in enumerate(sheet):
    s.paste(p.resize((300, 300)), (n % 4 * 300, n // 4 * 300))
s.save("photos_sheet.jpg", quality=88)
