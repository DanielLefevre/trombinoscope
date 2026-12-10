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

def silhouette(w=300, h=400):
    """Image « pas de photo » : la même silhouette grise pour tous les élèves concernés."""
    im = Image.new("RGB", (w, h), (225, 225, 228)); d = ImageDraw.Draw(im)
    d.ellipse([w * .3, h * .18, w * .7, h * .5], fill=(175, 175, 180))
    d.ellipse([w * .12, h * .56, w * .88, h * 1.2], fill=(175, 175, 180))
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
    # Format École Directe : « Classe : 4A_Mme NOM »
    return f"Classe : {classe}_{prof}"

TAILLE_NOM = 7.5

def lignes_nom(texte, largeur_max):
    """Une ligne, ou deux si le nom est trop long pour la case (comme École Directe)."""
    if pdfmetrics.stringWidth(texte, "DV", TAILLE_NOM) <= largeur_max:
        return [texte]
    mots = texte.split()
    meilleur = None
    for i in range(1, len(mots)):
        a, b = " ".join(mots[:i]), " ".join(mots[i:])
        w = max(pdfmetrics.stringWidth(a, "DV", TAILLE_NOM), pdfmetrics.stringWidth(b, "DV", TAILLE_NOM))
        if meilleur is None or w < meilleur[0]:
            meilleur = (w, [a, b])
    return meilleur[1] if meilleur else [texte]

def pages(liste):
    par_page = COLS * ROWS
    return [liste[i:i + par_page] for i in range(0, len(liste), par_page)]

def disposition(nb_pages, deux_par_feuille):
    """Renvoie la taille de la feuille et, pour chaque page du trombinoscope : (feuille, décalage x, échelle)."""
    W, H = A4
    if not deux_par_feuille:
        return (W, H), [(i, 0, 1) for i in range(nb_pages)]
    k = (H / 2) / W  # deux pages A4 portrait côte à côte sur une feuille A4 paysage
    oy = (W - H * k) / 2
    return (H, W), [(i // 2, (i % 2) * H / 2, k, oy) for i in range(nb_pages)]

def pdf_texte(chemin, classe, prof, liste, rng, deux_par_feuille=False, sans_photo=(), case_vide=()):
    """PDF « normal » : photos en images + noms en vrai texte."""
    W, H = A4
    pp = pages(liste)
    taille, places = disposition(len(pp), deux_par_feuille)
    c = canvas.Canvas(chemin, pagesize=taille)
    c.setTitle(f"Faux trombinoscope {classe}")
    feuille_courante = 0
    for n, (eleves_page, place) in enumerate(zip(pp, places)):
        feuille, ox, k = place[:3]
        oy = place[3] if len(place) > 3 else 0
        if feuille != feuille_courante:
            c.showPage(); feuille_courante = feuille
        c.saveState(); c.translate(ox, oy); c.scale(k, k)
        if n == 0:
            c.setFont("DVB", 13)
            c.drawCentredString(W / 2, H - H * M_TOP / 2 - 4, titre(classe, prof))
        for i_case, ((x, y, cw, ch), (nom, pre)) in enumerate(zip(cases(W, H), eleves_page)):
            pw = cw * 0.55; ph = pw * 4 / 3
            rang = n * COLS * ROWS + i_case
            image = silhouette() if rang in sans_photo else visage(rng)
            if rang not in case_vide:
                buf = io.BytesIO(); image.save(buf, "JPEG", quality=85); buf.seek(0)
                c.drawImage(ImageReader(buf), x + (cw - pw) / 2, y + ch - ph - 4, pw, ph)
            c.setFont("DV", TAILLE_NOM)
            for i, l in enumerate(lignes_nom(f"{nom} {pre}", cw * 0.94)):
                c.drawCentredString(x + cw / 2, y + ch - ph - 14 - i * 9, l)
        c.setFont("DV", 7)
        c.drawCentredString(W / 2, H * M_BOTTOM / 2, f"DOCUMENT FICTIF — page {n + 1}")
        c.restoreState()
    c.showPage()
    c.save()

def pdf_scanne(chemin, classe, prof, liste, rng, dpi=150, deux_par_feuille=False):
    """PDF « scanné » : chaque feuille est une seule image, sans texte (pour tester l'OCR)."""
    W, H = A4
    pp = pages(liste)
    (FW, FH), places = disposition(len(pp), deux_par_feuille)
    px = dpi / 72
    c = canvas.Canvas(chemin, pagesize=(FW, FH))
    feuilles = {}
    for n, (eleves_page, place) in enumerate(zip(pp, places)):
        feuille, ox, k = place[:3]
        oy = place[3] if len(place) > 3 else 0
        if feuille not in feuilles:
            feuilles[feuille] = Image.new("RGB", (int(FW * px), int(FH * px)), "white")
        im = feuilles[feuille]; d = ImageDraw.Draw(im)
        s = px * k  # pixels par point de la page d'origine
        X = lambda x: ox * px + x * s
        Y = lambda y: (FH - oy - H * k) * px + y * s  # y mesuré depuis le haut de la page d'origine
        f_n = ImageFont.truetype(FONT, max(6, int(TAILLE_NOM * s)))
        if n == 0:
            d.text((X(W / 2), Y(H * M_TOP / 2)), titre(classe, prof), font=ImageFont.truetype(FONT_B, int(13 * s)), fill="black", anchor="mm")
        for (x, y, cw, ch), (nom, pre) in zip(cases(W, H), eleves_page):
            pw = cw * 0.55; ph = pw * 4 / 3
            top = (H - (y + ch)) + 4
            v = visage(rng).resize((int(pw * s), int(ph * s)))
            im.paste(v, (int(X(x + (cw - pw) / 2)), int(Y(top))))
            for i, l in enumerate(lignes_nom(f"{nom} {pre}", cw * 0.94)):
                d.text((X(x + cw / 2), Y(top + ph + 10 + i * 9)), l, font=f_n, fill="black", anchor="mm")
        d.text((X(W / 2), Y(H - H * M_BOTTOM / 2)), f"DOCUMENT FICTIF — page {n + 1}",
               font=ImageFont.truetype(FONT, max(6, int(7 * s))), fill="black", anchor="mm")
    for f in sorted(feuilles):
        buf = io.BytesIO(); feuilles[f].save(buf, "JPEG", quality=85); buf.seek(0)
        c.drawImage(ImageReader(buf), 0, 0, FW, FH); c.showPage()
    c.save()

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "."
    os.makedirs(out, exist_ok=True)
    rng = random.Random(2026)
    l4b = eleves(rng, 33); l4b[4] = ("DE LA ROCHEFOUCAULD-VILLENEUVE", "Marie-Clémentine"); l4b[17] = ("SAINT-LUBIN DES AUBRAIS", "Jean-Baptiste")
    pdf_texte(os.path.join(out, "faux-trombi-4B.pdf"), "4B", "Mme LAMBERTIN", l4b, rng)
    attendu = {"faux-trombi-4B.pdf": {"classe": "4B", "prof": "Mme LAMBERTIN", "noms": [f"{n} {p}" for n, p in l4b]}}
    l3a = eleves(rng, 27); l3a[8] = ("LE GOFF-KERHERVÉ", "Anne-Sophie")
    # 3A : trois élèves avec la silhouette « pas de photo » et un élève sans aucune image (comme sur École Directe).
    pdf_texte(os.path.join(out, "faux-trombi-3A.pdf"), "3A", "M. CORBELLINI", l3a, rng, sans_photo={5, 12, 20}, case_vide={23})
    l5c = eleves(rng, 34)
    pdf_scanne(os.path.join(out, "faux-trombi-5C-scanne.pdf"), "5C", "Mme VERNOUILLET", l5c, rng, dpi=200)
    attendu["faux-trombi-3A.pdf"] = {"classe": "3A", "prof": "M. CORBELLINI", "noms": [f"{n} {p}" for n, p in l3a]}
    attendu["faux-trombi-5C-scanne.pdf"] = {"classe": "5C", "prof": "Mme VERNOUILLET", "noms": [f"{n} {p}" for n, p in l5c]}
    import json
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tests", "attendu.json"), "w") as f:
        json.dump(attendu, f, ensure_ascii=False, indent=1)
    print("OK")
