"""Extract the logo and launcher icon from the APK and make web-sized images.
Uses Pillow when it can be installed; otherwise copies the originals."""
import io, os, shutil, subprocess, sys, zipfile

apk, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
with zipfile.ZipFile(apk) as z:
    logo = z.read("assets/logo.png")
    icon = z.read("res/o-.png")  # 192 px rounded launcher icon

def fallback():
    open(os.path.join(out, "logo.webp"), "wb").write(logo)
    open(os.path.join(out, "icon-192.png"), "wb").write(icon)
    open(os.path.join(out, "favicon.png"), "wb").write(icon)
    open(os.path.join(out, "og.jpg"), "wb").write(icon)
    print("assets: copied originals (Pillow unavailable)")

try:
    try:
        from PIL import Image
    except ImportError:
        subprocess.run([sys.executable, "-m", "pip", "install", "--quiet",
                        "--target", "/tmp/pil", "pillow"], check=True, timeout=120)
        sys.path.insert(0, "/tmp/pil")
        from PIL import Image
except Exception as e:  # noqa: BLE001
    print("Pillow not available:", e)
    fallback()
    sys.exit(0)

L = Image.open(io.BytesIO(logo)).convert("RGBA")
I = Image.open(io.BytesIO(icon)).convert("RGBA")

def save_logo(w, name):
    h = round(L.height * w / L.width)
    L.resize((w, h), Image.LANCZOS).save(os.path.join(out, name), "WEBP", quality=84, method=6)

save_logo(480, "logo.webp")
I.save(os.path.join(out, "icon-192.png"), optimize=True)
I.resize((64, 64), Image.LANCZOS).save(os.path.join(out, "favicon.png"), optimize=True)

# Social share card: logo on the site's navy, 1200x630
og = Image.new("RGB", (1200, 630), (10, 26, 74))
glow = Image.new("RGBA", (1200, 630), (0, 0, 0, 0))
from PIL import ImageDraw, ImageFilter
d = ImageDraw.Draw(glow)
d.ellipse((300, 60, 900, 570), fill=(29, 68, 224, 150))
glow = glow.filter(ImageFilter.GaussianBlur(90))
og.paste(glow, (0, 0), glow)
w = 640; h = round(L.height * w / L.width)
lg = L.resize((w, h), Image.LANCZOS)
og.paste(lg, ((1200 - w) // 2, (630 - h) // 2), lg)
og.save(os.path.join(out, "og.jpg"), "JPEG", quality=84)
print("assets: optimized with Pillow")
