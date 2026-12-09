# One-off: draws the app icons and the link-preview image (og.png).
# Run from the project folder: python scripts/assets/make-images.py
from PIL import Image, ImageDraw, ImageFont
import os

BLUE, WHITE, INK, PAPER, MUTED, LINE = (31, 98, 216), (255, 255, 255), (20, 20, 20), (247, 246, 242), (92, 92, 86), (217, 214, 205)
FONTS = "C:/Windows/Fonts/"

def font(name, size):
    for f in (name, "arial.ttf"):
        try:
            return ImageFont.truetype(os.path.join(FONTS, f), size)
        except OSError:
            pass
    return ImageFont.load_default()

def icon(size, path):
    s = 4  # draw big, then shrink for smooth edges
    im = Image.new("RGBA", (size * s, size * s), BLUE + (255,))
    d = ImageDraw.Draw(im)
    u = size * s / 64
    for (x, y, a) in [(12, 12, 255), (34, 12, 255), (12, 34, 90), (34, 34, 255)]:
        d.rounded_rectangle([x * u, y * u, (x + 18) * u, (y + 18) * u], radius=4 * u, fill=(255, 255, 255, a))
    im = im.resize((size, size), Image.LANCZOS).convert("RGB")
    im.save(path)

icon(180, "public/apple-touch-icon.png")
icon(512, "public/icon-512.png")

W, H, s = 1200, 630, 2
im = Image.new("RGB", (W * s, H * s), PAPER)
d = ImageDraw.Draw(im)
d.text((80 * s, 70 * s), "Diggsy", font=font("segoeuib.ttf", 64 * s), fill=INK)
d.text((80 * s, 170 * s), "Can you beat my score?", font=font("segoeuib.ttf", 72 * s), fill=INK)
d.text((80 * s, 270 * s), "What did the internet dig into yesterday?", font=font("segoeui.ttf", 40 * s), fill=MUTED)
for i, on in enumerate([1, 1, 0, 1, 1]):
    x = (80 + i * 118) * s
    box = [x, 360 * s, x + 100 * s, 460 * s]
    if on:
        d.rounded_rectangle(box, radius=18 * s, fill=BLUE)
    else:
        d.rounded_rectangle(box, radius=18 * s, fill=WHITE, outline=LINE, width=5 * s)
d.text((80 * s, 510 * s), "5 rounds · 2 minutes · no sign-up", font=font("segoeui.ttf", 36 * s), fill=MUTED)
im.resize((W, H), Image.LANCZOS).save("public/og.png", optimize=True)
print("ok")
