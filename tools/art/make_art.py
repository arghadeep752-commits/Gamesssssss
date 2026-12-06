#!/usr/bin/env python3
"""Moulika's UI art from OpenAI's image models: the app icon, the HUD icon set, the diary paper and the chalkboard.

    OPENAI_API_KEY=... python3 tools/art/make_art.py OUT_DIR

The key comes from the environment and is never printed. Each picture is tried with the newest image model first.
"""
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.request

KEY = os.environ.get("OPENAI_API_KEY", "").strip()
MODELS = ["gpt-image-1.5", "gpt-image-1", "dall-e-3"]

STYLE_ICON = ("Flat minimal modern mobile game UI icons. Each icon is one bold, solid white glyph with rounded "
              "corners and a consistent thick stroke, centred in its cell with generous empty space around it, on a "
              "plain pure black background. No text, no letters, no numbers, no frames, no circles behind the icons, "
              "no shadows, no gradients.")

ART = {
    "icons_a": {
        "size": "1536x1024", "quality": "high",
        "prompt": STYLE_ICON + " A neat 3 columns by 2 rows grid of six icons, evenly spaced: "
                  "1) an open hand seen from the palm side, 2) an old-fashioned key, 3) a closed door with a round knob, "
                  "4) a tall two-door wardrobe, 5) a claw hammer, 6) a handheld torch (flashlight) pointing up with three short light rays.",
    },
    "icons_b": {
        "size": "1536x1024", "quality": "high",
        "prompt": STYLE_ICON + " A neat 3 columns by 2 rows grid of six icons, evenly spaced: "
                  "1) a padlock, 2) a sheet of paper with a folded corner and three lines, 3) two downward chevrons stacked, "
                  "4) two upward chevrons stacked, 5) a pause symbol made of two vertical bars, 6) an arrow pointing out of an open box (exit).",
    },
    "app_icon": {
        "size": "1024x1024", "quality": "high",
        "prompt": "App icon for a mobile Indian horror game. A close-up portrait of a pale, ghostly Indian school teacher in "
                  "her fifties: white cotton saree with a thin red border, long loose black hair, a small red bindi, a cold "
                  "stare with faintly glowing eyes. Behind her a dark green school chalkboard with faint chalk scribbles. Low "
                  "warm light from a single bulb above, deep shadows, high contrast, realistic painterly style, centred "
                  "composition filling the square, readable at small size. No text, no letters, no logo, no border.",
    },
    "paper": {
        "size": "1024x1536", "quality": "medium",
        "prompt": "Top-down flat photograph of one blank page from an old Indian school exercise book: yellowed, slightly "
                  "creased paper with faint blue ruled lines and a red margin line on the left, a pale tea stain near a "
                  "corner, soft even lighting, the page fills the whole frame edge to edge. No writing, no text, no hands, "
                  "no table visible.",
    },
    "chalkboard": {
        "size": "1536x1024", "quality": "medium",
        "prompt": "A dusty old dark green school chalkboard filling the whole frame, seen straight on, smudged with faint "
                  "erased chalk marks and streaks, subtle texture, dim moody light. Empty: no writing, no text, no frame visible.",
    },
}


def log(*a):
    print(*a, flush=True)


def gen(prompt, size, quality, model):
    body = {"model": model, "prompt": prompt, "n": 1}
    if model == "dall-e-3":
        body["size"] = {"1536x1024": "1792x1024", "1024x1536": "1024x1792"}.get(size, size)
        body["quality"] = "hd" if quality == "high" else "standard"
    else:
        body["size"] = size
        body["quality"] = quality
    req = urllib.request.Request("https://api.openai.com/v1/images/generations", data=json.dumps(body).encode(),
                                 method="POST", headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                d = json.loads(r.read())
                item = d["data"][0]
                if item.get("b64_json"):
                    return base64.b64decode(item["b64_json"]), 200, ""
                with urllib.request.urlopen(item["url"], timeout=300) as r2:
                    return r2.read(), 200, ""
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:400]
            if e.code in (429, 500, 502, 503) and attempt < 2:
                time.sleep(10 * (attempt + 1))
                continue
            return None, e.code, msg
        except Exception as e:                                 # network trouble
            if attempt < 2:
                time.sleep(10)
                continue
            return None, 0, str(e)[:200]
    return None, 0, "gave up"


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "art"
    os.makedirs(out, exist_ok=True)
    if not KEY:
        log("no OpenAI key")
        return 1
    good_model = None
    made = 0
    for name, a in ART.items():
        models = [good_model] if good_model else MODELS
        for m in models:
            img, st, msg = gen(a["prompt"], a["size"], a["quality"], m)
            if img:
                open(os.path.join(out, name + ".png"), "wb").write(img)
                log("%-12s ok with %s (%d KB)" % (name, m, len(img) // 1024))
                good_model = m
                made += 1
                break
            log("%-12s %s -> %s %s" % (name, m, st, " ".join(msg.split())))
            if st == 401 or "credit_balance_exhausted" in msg or "billing_hard_limit" in msg:
                log("the OpenAI account cannot pay for images right now: stopping")
                return 1
    log("pictures made: %d of %d" % (made, len(ART)))
    return 0 if made else 1


if __name__ == "__main__":
    sys.exit(main())
