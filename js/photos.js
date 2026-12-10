// Photos : affichage et repérage des élèves sans vraie photo.
//
// Sur les trombinoscopes, un élève sans photo apparaît soit avec une case vide,
// soit avec la même silhouette que les autres élèves sans photo. On compare donc des
// « empreintes » (photo réduite à 16 × 16 points gris) : des photos quasi identiques
// entre plusieurs élèves, ou une image presque unie, signalent une photo absente.

export const enBlob = (donnees) =>
  !donnees ? null : donnees instanceof Blob ? donnees : new Blob([donnees], { type: "image/jpeg" });

const N = 16; // taille de l'empreinte
const SEUIL_IDENTIQUE = 1; // écart moyen (sur 255) en dessous duquel deux photos sont « la même image »

export async function empreinte(donnees) {
  const blob = enBlob(donnees);
  if (!blob) return null;
  try {
    const image = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = c.height = N;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(image, 0, 0, N, N);
    image.close?.();
    const d = g.getImageData(0, 0, N, N).data;
    const v = new Uint8Array(N * N);
    for (let i = 0; i < N * N; i++) v[i] = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
    return v;
  } catch {
    return null; // image illisible : traitée comme absente
  }
}

const ecart = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s / a.length; };
const unie = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length < 30; };

// Renvoie l'ensemble des identifiants d'élèves sans vraie photo.
// liste : [{ id, photo }]
export async function elevesSansPhoto(liste) {
  const empreintes = await Promise.all(liste.map((e) => empreinte(e.photo)));
  const resultat = new Set();
  liste.forEach((e, i) => {
    const a = empreintes[i];
    if (!a || unie(a)) { resultat.add(e.id); return; }
    for (let j = 0; j < liste.length; j++) {
      if (j !== i && empreintes[j] && ecart(a, empreintes[j]) < SEUIL_IDENTIQUE) { resultat.add(e.id); return; }
    }
  });
  return resultat;
}
