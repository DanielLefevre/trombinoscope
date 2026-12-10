"""Génère les icônes de l'app."""
import sys
from PIL import Image, ImageDraw
def icone(t):
    s = 4  # suréchantillonnage
    T = t * s
    im = Image.new("RGB", (T, T), (37, 99, 235)); d = ImageDraw.Draw(im)
    # carte photo
    cw, ch = T * 0.52, T * 0.62
    x0, y0 = (T - cw) / 2, T * 0.17
    d.rounded_rectangle([x0, y0, x0 + cw, y0 + ch], radius=T * 0.05, fill="white")
    cx = T / 2
    d.ellipse([cx - T*0.11, y0 + ch*0.14, cx + T*0.11, y0 + ch*0.14 + T*0.22], fill=(37, 99, 235))
    d.pieslice([cx - T*0.19, y0 + ch*0.55, cx + T*0.19, y0 + ch*1.15], 180, 360, fill=(37, 99, 235))
    d.rounded_rectangle([x0 + cw*0.12, y0 + ch + T*0.04, x0 + cw*0.88, y0 + ch + T*0.09], radius=T*0.02, fill="white")
    return im.resize((t, t), Image.LANCZOS)
for t in (180, 192, 512):
    icone(t).save(f"{sys.argv[1]}/icone-{t}.png")
