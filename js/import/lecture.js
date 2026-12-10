// Lecture d'un trombinoscope PDF, entièrement dans l'iPhone.
// Grille fixe : 5 colonnes × 6 lignes par page ; marges haut 8 %, bas 12 %, gauche 2 %, droite 2 %.
// Chaque case : une photo et un nom (1 ou 2 lignes). Les cases vides sont ignorées.
// Noms : texte du PDF ; à défaut, OCR (Tesseract, intégré à l'app).

import * as pdfjs from "../../vendor/pdfjs/pdf.min.mjs";
import { reconnaitre, terminerOcr } from "./ocr.js";

pdfjs.GlobalWorkerOptions.workerSrc = new URL("../../vendor/pdfjs/pdf.worker.min.mjs", import.meta.url).href;

export const GRILLE = { colonnes: 5, lignes: 6, haut: 0.08, bas: 0.12, gauche: 0.02, droite: 0.02 };

const ECHELLE_MAX = 4;            // 4 pixels par point : photos nettes, texte lisible par l'OCR
const PIXELS_MAX = 14e6;          // limite de taille d'image sur iPhone
const SEUIL_ENCRE = 26;           // un pixel « encré » est plus foncé que 255 - 26
const PHOTO_LARGEUR_MAX = 360;    // taille des photos enregistrées
const CONFIANCE_MIN = 75;         // en dessous, le nom lu par OCR est signalé « à vérifier »

// ————— Titre « Classe : 4A_Mme NOM » —————
export function analyserTitre(texte) {
  const t = (texte || "").replace(/\s+/g, " ").trim();
  let m = t.match(/Classe\s*:?\s*([^_]+?)\s*_\s*(.+)$/i);
  if (m) return { classe: nettoyerClasse(m[1]), prof: nettoyerProf(m[2]) };
  // OCR : le « _ » est parfois lu comme un espace.
  m = t.match(/Classe\s*:?\s*(\S+?)[\s_]+((?:M\.?|Mme|Mlle|Mr|Monsieur|Madame)\b.*)$/i);
  if (m) return { classe: nettoyerClasse(m[1]), prof: nettoyerProf(m[2]) };
  m = t.match(/Classe\s*:?\s*(\S+)/i);
  return { classe: m ? nettoyerClasse(m[1]) : "", prof: "" };
}
const nettoyerClasse = (s) => s.replace(/[^\p{L}\p{N}\s-]/gu, "").trim();
function nettoyerProf(s) {
  let p = s.replace(/\s+/g, " ").trim();
  p = p.replace(/^(Mme|Mlle|M|Mr)\.?\s*/i, (x, civ) => ({ mme: "Mme ", mlle: "Mlle ", m: "M. ", mr: "M. " })[civ.toLowerCase()]);
  return p;
}

// Nettoie un nom lu (texte du PDF ou OCR) : lettres, espaces, tirets, apostrophes.
export function nettoyerNom(s) {
  return (s || "").replace(/[’`]/g, "'").replace(/[^\p{L}\s'-]/gu, " ").replace(/\s+/g, " ").replace(/^[-' ]+|[-' ]+$/g, "").trim();
}

// ————— Lecture d'un fichier —————
// suivi(message) est appelé pour afficher l'avancement.
export async function lirePdf(fichier, suivi = () => {}) {
  const donnees = new Uint8Array(await fichier.arrayBuffer());
  const doc = await pdfjs.getDocument({
    data: donnees,
    isEvalSupported: false,      // compatible avec le verrou de sécurité
    disableFontFace: true,       // pas de polices à charger
    useSystemFonts: false,
    useWorkerFetch: false,       // le lecteur ne télécharge rien
    stopAtErrors: false,
    verbosity: 0,
  }).promise;

  const resultat = { fichier: fichier.name, classe: "", prof: "", eleves: [], pages: doc.numPages };
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      suivi(`${fichier.name} — page ${n} sur ${doc.numPages}`);
      const page = await doc.getPage(n);
      await lirePage(page, n, resultat, (m) => suivi(`${fichier.name} — page ${n} sur ${doc.numPages} — ${m}`));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  if (!resultat.classe) {
    // Dernier recours : le nom du fichier (ex. « 4A.pdf »).
    resultat.classe = fichier.name.replace(/\.pdf$/i, "").replace(/[_]+/g, " ").trim();
    resultat.classeIncertaine = true;
  }
  return resultat;
}

export { terminerOcr };

async function lirePage(page, numero, resultat, suivi) {
  const vue1 = page.getViewport({ scale: 1 });
  const W = vue1.width, H = vue1.height;

  // 1. Texte de la page, avec la position de chaque morceau (repère : coin haut-gauche, en points).
  const contenu = await page.getTextContent();
  const textes = contenu.items
    .filter((it) => it.str && it.str.trim())
    .map((it) => {
      const [x, y] = vue1.convertToViewportPoint(it.transform[4], it.transform[5]);
      const h = Math.hypot(it.transform[2], it.transform[3]) || it.height || 8;
      return { str: it.str, x, y: y - h, w: it.width, h, cx: x + it.width / 2, cy: y - h / 2 };
    });

  // 2. Image de la page en mémoire, pour découper les photos et repérer les cases vides.
  const echelle = Math.min(ECHELLE_MAX, Math.sqrt(PIXELS_MAX / (W * H)));
  const vue = page.getViewport({ scale: echelle });
  const toile = document.createElement("canvas");
  toile.width = Math.floor(vue.width); toile.height = Math.floor(vue.height);
  const ctx = toile.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, toile.width, toile.height);
  await page.render({ canvasContext: ctx, viewport: vue }).promise;
  const pixels = ctx.getImageData(0, 0, toile.width, toile.height);

  try {
    // 3. Titre (première page) : « Classe : 4A_Mme NOM », dans la marge du haut.
    if (numero === 1) {
      const enHaut = textes.filter((t) => t.cy < H * GRILLE.haut);
      let titre = lignesDeTexte(enHaut).join(" ");
      if (!/classe/i.test(titre)) {
        suivi("lecture du titre");
        const bande = decouper(toile, 0, 0, toile.width, Math.round(H * GRILLE.haut * echelle));
        titre = (await reconnaitre(bande, { ligne: true })).texte;
      }
      Object.assign(resultat, analyserTitre(titre));
    }

    // 4. Les cases de la grille : on repère d'abord la photo de chaque case…
    const cw = W * (1 - GRILLE.gauche - GRILLE.droite) / GRILLE.colonnes;
    const ch = H * (1 - GRILLE.haut - GRILLE.bas) / GRILLE.lignes;
    const cases = [];
    for (let r = 0; r < GRILLE.lignes; r++) {
      for (let c = 0; c < GRILLE.colonnes; c++) {
        const x0 = W * GRILLE.gauche + c * cw, y0 = H * GRILLE.haut + r * ch;
        const px0 = Math.floor(x0 * echelle), py0 = Math.floor(y0 * echelle);
        const pw = Math.floor(cw * echelle), ph = Math.floor(ch * echelle);
        const profil = profilEncre(pixels, px0, py0, pw, ph);
        cases.push({ r, c, x0, y0, px0, py0, pw, ph, profil, photo: plusGrandBloc(profil.lignes, ph), textes: [] });
      }
    }
    const caseEn = (r, c) => cases[r * GRILLE.colonnes + c];

    // … puis on range chaque morceau de texte dans sa case. Un texte placé AU-DESSUS de la photo
    // d'une case est la 2e ligne du nom de l'élève de la case du dessus (nom trop long qui déborde).
    for (const t of textes) {
      const c = Math.floor((t.cx - W * GRILLE.gauche) / cw);
      let r = Math.floor((t.cy - H * GRILLE.haut) / ch);
      if (c < 0 || c >= GRILLE.colonnes || r < 0) continue;
      if (r >= GRILLE.lignes) {
        // Dans la marge du bas : seulement si c'est juste sous la dernière ligne (débordement).
        if (t.cy - (H * GRILLE.haut + GRILLE.lignes * ch) > ch * 0.2) continue;
        r = GRILLE.lignes - 1;
      } else {
        const k = caseEn(r, c);
        const auDessusPhoto = k.photo && (t.cy - k.y0) * echelle < k.photo.debut;
        const colléEnHaut = (t.cy - k.y0) < ch * 0.08;
        if (r > 0 && (auDessusPhoto || colléEnHaut)) r--;
      }
      caseEn(r, c).textes.push(t);
    }

    for (const k of cases) {
      // Zone où chercher un nom par OCR : sous la photo, jusqu'à la photo de la case du dessous.
      const dessous = k.r + 1 < GRILLE.lignes ? caseEn(k.r + 1, k.c) : null;
      k.extension = dessous?.photo ? dessous.photo.debut : Math.floor(k.ph * 0.2);
      const eleve = await lireCase(k, toile, pixels, echelle, () => suivi(`élève ${k.r * GRILLE.colonnes + k.c + 1}`));
      if (eleve) resultat.eleves.push({ ...eleve, page: numero });
    }
  } finally {
    toile.width = toile.height = 0; // libère la mémoire tout de suite (important sur iPhone)
  }
}

// Regroupe des morceaux de texte en lignes (de haut en bas, puis de gauche à droite).
function lignesDeTexte(morceaux) {
  const tries = [...morceaux].sort((a, b) => a.cy - b.cy || a.x - b.x);
  const lignes = [];
  for (const m of tries) {
    const l = lignes.find((l) => Math.abs(l.cy - m.cy) < Math.max(l.h, m.h) * 0.5);
    if (l) l.items.push(m); else lignes.push({ cy: m.cy, h: m.h, items: [m] });
  }
  return lignes.map((l) => l.items.sort((a, b) => a.x - b.x).map((i) => i.str).join(" ").replace(/\s+/g, " ").trim());
}

// La photo d'une case : le plus grand bloc de lignes encrées (le texte forme des blocs bien plus petits).
function plusGrandBloc(lignes, limite) {
  const b = blocsDeLignes(lignes, limite).sort((a, b) => (b.fin - b.debut) - (a.fin - a.debut))[0];
  return b && b.fin - b.debut > limite * 0.15 ? b : null;
}

async function lireCase(k, toile, pixels, echelle, suivi) {
  const { px0, py0, pw, ph, y0, profil, textes } = k;
  const texteCase = nettoyerNom(lignesDeTexte(textes).join(" "));
  if (!texteCase && profil.total < 0.002) return null; // case vide

  // Si le texte du nom touche la photo, on arrête la photo au-dessus du texte.
  let bloc = k.photo;
  const propres = textes.filter((t) => t.cy >= y0 && (!bloc || (t.cy - y0) * echelle > bloc.debut));
  if (bloc && propres.length) {
    const hautTexte = Math.floor((Math.min(...propres.map((t) => t.y)) - y0) * echelle) - 2;
    if (bloc.fin > hautTexte) bloc = plusGrandBloc(profil.lignes, Math.max(0, hautTexte));
  }

  let photo = null;
  if (bloc) {
    const cols = colonnesEncrees(pixels, px0, py0 + bloc.debut, pw, bloc.fin - bloc.debut);
    if (cols) photo = await enPhoto(toile, px0 + cols.debut, py0 + bloc.debut, cols.fin - cols.debut, bloc.fin - bloc.debut);
  }
  if (!photo && !texteCase) return null;
  if (texteCase) return { photo, texte: texteCase, source: "texte", aVerifier: !photo };

  // Pas de texte dans le PDF : OCR sous la photo (jusqu'à la photo de la case du dessous).
  suivi();
  const debutNom = bloc ? bloc.fin + 2 : Math.floor(ph * 0.7);
  const hauteur = Math.min(ph + k.extension, toile.height - py0) - debutNom;
  if (hauteur < 6) return { photo, texte: "", source: "ocr", aVerifier: true };
  const zone = decouper(toile, px0, py0 + debutNom, pw, hauteur);
  const { texte, confiance } = await reconnaitre(zone);
  const nom = nettoyerNom(texte);
  return { photo, texte: nom, source: "ocr", confiance, aVerifier: !nom || confiance < CONFIANCE_MIN || !photo };
}

// Proportion de pixels encrés, ligne par ligne, dans un rectangle.
function profilEncre({ data, width }, x0, y0, w, h) {
  const lignes = new Float32Array(h);
  let total = 0;
  for (let y = 0; y < h; y++) {
    let n = 0;
    let i = ((y0 + y) * width + x0) * 4;
    for (let x = 0; x < w; x++, i += 4) {
      if (255 - Math.min(data[i], data[i + 1], data[i + 2]) > SEUIL_ENCRE) n++;
    }
    lignes[y] = n / w;
    total += n;
  }
  return { lignes, total: total / (w * h) };
}

// Blocs de lignes encrées séparés par des lignes blanches.
function blocsDeLignes(lignes, limite) {
  const blocs = [];
  let debut = -1;
  for (let y = 0; y <= limite; y++) {
    const encree = y < limite && lignes[y] > 0.01;
    if (encree && debut < 0) debut = y;
    if (!encree && debut >= 0) { blocs.push({ debut, fin: y }); debut = -1; }
  }
  return blocs;
}

function colonnesEncrees({ data, width }, x0, y0, w, h) {
  let debut = -1, fin = -1;
  for (let x = 0; x < w; x++) {
    let n = 0;
    for (let y = 0; y < h; y += 2) {
      const i = ((y0 + y) * width + x0 + x) * 4;
      if (255 - Math.min(data[i], data[i + 1], data[i + 2]) > SEUIL_ENCRE) n++;
    }
    if (n / (h / 2) > 0.05) { if (debut < 0) debut = x; fin = x + 1; }
  }
  return debut < 0 ? null : { debut, fin };
}

function decouper(source, x, y, w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  c.getContext("2d").drawImage(source, x, y, w, h, 0, 0, w, h);
  return c;
}

function enPhoto(source, x, y, w, h) {
  const k = Math.min(1, PHOTO_LARGEUR_MAX / w);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(source, x, y, w, h, 0, 0, c.width, c.height);
  return new Promise((ok) => c.toBlob((b) => { c.width = c.height = 0; ok(b); }, "image/jpeg", 0.85));
}
