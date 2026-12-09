# Icons and Play artwork for Navbat. Run with uv + pillow.
import sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
OR = (234, 88, 12); OR2 = (251, 146, 60); BG = (242, 242, 240); INK = (24, 24, 27); W = (255, 255, 255)
A = "assets/"; P = sys.argv[1] if len(sys.argv) > 1 else "D:/Загрузки/navbat-play/"
FONT = "node_modules/@expo-google-fonts/onest/800ExtraBold/Onest_800ExtraBold.ttf"
FONT_M = "node_modules/@expo-google-fonts/onest/500Medium/Onest_500Medium.ttf"

def glyph(size, color=W, scale=1.0):
    """calendar with a check mark, centered, drawn at 4x and scaled down"""
    S = size * 4; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    g = S * scale; ox = (S - g) / 2; oy = (S - g) / 2
    sw = int(g * 0.085)
    x0, y0, x1, y1 = ox + g * 0.12, oy + g * 0.2, ox + g * 0.88, oy + g * 0.9
    d.rounded_rectangle([x0, y0, x1, y1], radius=g * 0.14, outline=color, width=sw)
    d.line([x0 + sw / 2, y0 + g * 0.2, x1 - sw / 2, y0 + g * 0.2], fill=color, width=sw)
    for fx in (0.33, 0.67):
        cx = ox + g * fx; ry = y0 + sw * 0.45; d.line([cx, oy + g * 0.1, cx, ry], fill=color, width=sw)
        r = sw / 2; d.ellipse([cx - r, oy + g * 0.1 - r, cx + r, oy + g * 0.1 + r], fill=color); d.ellipse([cx - r, ry - r, cx + r, ry + r], fill=color)
    pts = [(ox + g * 0.32, oy + g * 0.6), (ox + g * 0.45, oy + g * 0.73), (ox + g * 0.69, oy + g * 0.49)]
    d.line(pts, fill=color, width=int(sw * 1.05), joint="curve")
    for p in (pts[0], pts[2]): r = sw * 0.52; d.ellipse([p[0] - r, p[1] - r, p[0] + r, p[1] + r], fill=color)
    return im.resize((size, size), Image.LANCZOS)

def grad(w, h, a=OR2, b=OR):
    im = Image.new("RGB", (w, h), b); px = im.load()
    for y in range(h):
        for x in range(w):
            t = min(1, max(0, (x / w * 0.35 + (h - y) / h * 0.65)))
            px[x, y] = tuple(int(b[i] + (a[i] - b[i]) * t * 0.55) for i in range(3))
    return im

def icon(size):
    bg = grad(size, size).convert("RGBA"); bg.alpha_composite(glyph(size, scale=0.6)); return bg

icon(1024).convert("RGB").save(A + "icon.png")
Image.new("RGB", (1024, 1024), OR).save(A + "android-icon-background.png")
glyph(1024, scale=0.5).save(A + "android-icon-foreground.png")
glyph(1024, color=(0, 0, 0), scale=0.5).save(A + "android-icon-monochrome.png")
sp = Image.new("RGBA", (512, 512), (0, 0, 0, 0)); d = ImageDraw.Draw(sp); d.rounded_rectangle([56, 56, 456, 456], radius=120, fill=OR); sp.alpha_composite(glyph(512, scale=0.5)); sp.save(A + "splash-icon.png")
glyph(96, scale=0.9).save(A + "notification-icon.png")
icon(48).save(A + "favicon.png")
# Play: 512 icon, 1024x500 feature graphic
icon(512).convert("RGB").save(P + "icon-512.png")
fg = grad(1024, 500).convert("RGBA"); d = ImageDraw.Draw(fg)
for (cx, cy, r, al) in ((900, 60, 260, 30), (980, 470, 170, 22), (60, 520, 200, 18)):
    o = Image.new("RGBA", fg.size, (0, 0, 0, 0)); ImageDraw.Draw(o).ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 255, 255, al)); fg.alpha_composite(o)
tile = Image.new("RGBA", (170, 170), (0, 0, 0, 0)); ImageDraw.Draw(tile).rounded_rectangle([0, 0, 169, 169], radius=48, fill=(255, 255, 255, 46)); tile.alpha_composite(glyph(170, scale=0.62))
fg.alpha_composite(tile, (84, 165))
f1 = ImageFont.truetype(FONT, 92); f2 = ImageFont.truetype(FONT_M, 33)
d.text((290, 160), "navbat", font=f1, fill=W)
d.text((294, 278), "Запись онлайн · Onlayn yozilish", font=f2, fill=(255, 255, 255, 235))
fg.convert("RGB").save(P + "feature-1024x500.png")
print("ok")
