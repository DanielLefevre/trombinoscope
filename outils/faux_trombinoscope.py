"""Génère de FAUX trombinoscopes PDF (visages dessinés, noms inventés) pour tester l'app.
Grille : 5 colonnes x 6 lignes, marges haut 8 %, bas 12 %, gauche 2 %, droite 2 %.
Usage : python3 faux_trombinoscope.py DOSSIER_SORTIE
"""
import io, random, sys, os
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_B = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
pdfmetrics.registerFont(TTFont("DV", FONT))
pdfmetrics.registerFont(TTFont("DVB", FONT_B))

COLS, ROWS = 5, 6
M_TOP, M_BOTTOM, M_LEFT, M_RIGHT = 0.08, 0.12, 0.02, 0.02

PRENOMS = ["Zélie", "Anouk", "Basile", "Capucine", "Elouan", "Fantine", "Gaspard", "Héloïse",
           "Ilian", "Jade", "Kélian", "Léonie", "Malo", "Nolwenn", "Octave", "Perrine",
           "Quentin", "Romane", "Sacha", "Timéo", "Ulysse", "Victoire", "Wassim", "Yanis",
           "Aëlys", "Bérénice", "Côme", "Daphné", "Éloïse", "Félix", "Gabin", "Hortense",
           "Inès", "Joachim", "Lilou", "Marceau", "Noé", "Ombeline", "Pacôme", "Rose"]
NOMS = ["ABRIVARD", "BOUCHERIAU", "CALVEYRAC", "DESNOUETTES", "ESCOFFRAY", "FONTVIEILLE",
        "GRANDPIERRE", "HAUTECLOQUE", "ISNARDON", "JOUVENCEAU", "KERMOALIC", "LAFRAMBOISE",
        "MONTFERRIER", "NAVARREINS", "OLIVEIRAC", "PRÉVOTIÈRE", "QUINCAMPOIX", "ROCHEBLAVE",
        "SAINT-LUBIN", "TROUSSEVAL", "URVOAZEC", "VAUCHELLE", "WILLEMOTTE", "YZÉRONNE",
        "ALBARÈDE", "BLANCHEFORT", "CHATAIGNERAIE", "DUFRESNOIS", "ÉTCHEBARNE", "FAUCOMPRÉ"]

def visage(rng, w=300, h=400):
    """Dessine un visage de dessin animé (aucune vraie personne)."""
    fonds = [(214, 228, 240), (230, 230, 230), (220, 235, 220), (240, 228, 210)]
    peaux = [(255, 224, 196), (241, 194, 150), (224, 172, 125), (198, 134, 66), (141, 85, 36)]
    cheveux = [(40, 30, 20), (90, 60, 30), (200, 160, 80), (150, 60, 20), (20, 20, 20), (120, 120, 120)]
    im = Image.new("RGB", (w, h), rng.choice(fonds))
    d = ImageDraw.Draw(im)
    peau, chev = rng.choice(peaux), rng.choice(cheveux)
    cx, cy = w // 2, int(h * 0.45)
    fw, fh = int(w * rng.uniform(0.28, 0.34)), int(h * rng.uniform(0.27, 0.31))
    d.ellipse([cx - int(w * 0.45), int(h * 0.8), cx + int(w * 0.45), int(h * 1.3)], fill=rng.choice(
        [(60, 90, 160), (160, 50, 60), (50, 130, 90), (90, 90, 90), (200, 140, 40)]))
    d.rectangle([cx - fw // 3, cy + fh - 20, cx + fw // 3, int(h * 0.85)], fill=peau)
    if rng.random() < 0.5:  # cheveux longs
        d.ellipse([cx - fw - 25, cy - fh - 25, cx + fw + 25, cy + fh + 60], fill=chev)
    d.ellipse([cx - fw, cy - fh, cx + fw, cy + fh], fill=peau)
    d.chord([cx - fw - 8, cy - fh - 20, cx + fw + 8, cy + fh * 0.4], 180, 360, fill=chev)
    ey = cy - fh // 6
    for sx in (-1, 1):
        ex = cx + sx * fw // 2.4
        d.ellipse([ex - 14, ey - 9, ex + 14, ey + 9], fill="white")
        d.ellipse([ex - 6, ey - 6, ex + 6, ey + 6], fill=(40, 40, 60))
        d.line([ex - 16, ey - 22, ex + 16, ey - 22 - rng.randint(-4, 4)], fill=chev, width=5)
    if rng.random() < 0.3:  # lunettes
        for sx in (-1, 1):
            ex = cx + sx * fw // 2.4
            d.ellipse([ex - 22, ey - 18, ex + 22, ey + 18], outline=(30, 30, 30), width=4)
    d.line([cx, ey + 5, cx - 6, ey + 40, cx + 4, ey + 42], fill=(150, 100, 80), width=3)
    my = cy + fh // 2
    d.arc([cx - 30, my - 20, cx + 30, my + 15], 20, 160, fill=(150, 50, 50), width=5)
    return im

def eleves(rng, n):
    vus, res = set(), []
    while len(res) < n:
        nom, pre = rng.choice(NOMS), rng.choice(PRENOMS)
        if (nom, pre) not in vus:
            vus.add((nom, pre)); res.append((nom, pre))
    return res

def cases(W, H):
    gx, gy = W * M_LEFT, H * M_BOTTOM  # repère PDF : origine en bas
    cw = W * (1 - M_LEFT - M_RIGHT) / COLS
    ch = H * (1 - M_TOP - M_BOTTOM) / ROWS
    for r in range(ROWS):
        for c in range(COLS):
            yield gx + c * cw, gy + (ROWS - 1 - r) * ch, cw, ch

def titre(classe, prof):
    return f"Trombinoscope — Classe {classe} — Professeur principal : {prof}"

def pdf_texte(chemin, classe, prof, liste, rng):
    """PDF « normal » : photos en images + noms en vrai texte."""
    W, H = A4
    c = canvas.Canvas(chemin, pagesize=A4)
    c.setTitle(f"Faux trombinoscope {classe}")
    par_page = COLS * ROWS
    for p in range(0, len(liste), par_page):
        if p == 0:
            c.setFont("DVB", 13)
            c.drawCentredString(W / 2, H - H * M_TOP / 2 - 4, titre(classe, prof))
        for (x, y, cw, ch), (nom, pre) in zip(cases(W, H), liste[p:p + par_page]):
            pw = cw * 0.62; ph = pw * 4 / 3
            buf = io.BytesIO(); visage(rng).save(buf, "JPEG", quality=85); buf.seek(0)
            c.drawImage(ImageReader(buf), x + (cw - pw) / 2, y + ch - ph - 4, pw, ph)
            c.setFont("DV", 7.5)
            c.drawCentredString(x + cw / 2, y + ch - ph - 14, f"{nom} {pre}")
        c.setFont("DV", 7)
        c.drawCentredString(W / 2, H * M_BOTTOM / 2, f"DOCUMENT FICTIF — page {p // par_page + 1}")
        c.showPage()
    c.save()

def pdf_scanne(chemin, classe, prof, liste, rng, dpi=150):
    """PDF « scanné » : chaque page est une seule image, sans texte (pour tester l'OCR)."""
    W, H = A4
    k = dpi / 72
    c = canvas.Canvas(chemin, pagesize=A4)
    par_page = COLS * ROWS
    f_t = ImageFont.truetype(FONT_B, int(13 * k)); f_n = ImageFont.truetype(FONT, int(7.5 * k))
    for p in range(0, len(liste), par_page):
        im = Image.new("RGB", (int(W * k), int(H * k)), "white"); d = ImageDraw.Draw(im)
        if p == 0:
            d.text((W * k / 2, H * M_TOP / 2 * k), titre(classe, prof), font=f_t, fill="black", anchor="mm")
        for (x, y, cw, ch), (nom, pre) in zip(cases(W, H), liste[p:p + par_page]):
            pw = cw * 0.62; ph = pw * 4 / 3
            top = (H - (y + ch)) + 4  # repère image : origine en haut
            v = visage(rng).resize((int(pw * k), int(ph * k)))
            im.paste(v, (int((x + (cw - pw) / 2) * k), int(top * k)))
            d.text(((x + cw / 2) * k, (top + ph + 10) * k), f"{nom} {pre}", font=f_n, fill="black", anchor="mm")
        d.text((W * k / 2, (H - H * M_BOTTOM / 2) * k), f"DOCUMENT FICTIF — page {p // par_page + 1}",
               font=ImageFont.truetype(FONT, int(7 * k)), fill="black", anchor="mm")
        buf = io.BytesIO(); im.save(buf, "JPEG", quality=80); buf.seek(0)
        c.drawImage(ImageReader(buf), 0, 0, W, H); c.showPage()
    c.save()

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    rng = random.Random(2026)
    pdf_texte(os.path.join(out, "faux-trombi-4B.pdf"), "4e B", "Mme LAMBERTIN", eleves(rng, 33), rng)
    pdf_texte(os.path.join(out, "faux-trombi-3A.pdf"), "3e A", "M. CORBELLINI", eleves(rng, 27), rng)
    pdf_scanne(os.path.join(out, "faux-trombi-5C-scanne.pdf"), "5e C", "Mme VERNOUILLET", eleves(rng, 24), rng)
    print("OK")
