// OCR sur l'iPhone avec Tesseract, intégré à l'app (aucun téléchargement, aucun service extérieur).
// Utilisé seulement quand le PDF ne contient pas le texte des noms (document scanné).

let travailleur = null;

function demarrer() {
  if (!travailleur) travailleur = creer();
  return travailleur;
}

async function creer() {
  const [{ default: Tesseract }, { default: fraBase64 }] = await Promise.all([
    import("../../vendor/tesseract/tesseract.esm.min.js"),
    import("../../vendor/tesseract/fra-traineddata.js"),
  ]);
  const dico = Uint8Array.from(atob(fraBase64), (c) => c.charCodeAt(0));
  const adresse = (f) => new URL(`../../vendor/tesseract/${f}`, import.meta.url).href;
  return Tesseract.createWorker([{ code: "fra", data: dico }], 1 /* LSTM */, {
    workerPath: adresse("worker.min.js"),
    corePath: adresse("tesseract-core-simd-lstm.wasm.js"),
    workerBlobURL: false,
    cacheMethod: "none",   // rien n'est stocké ni téléchargé par Tesseract
    gzip: true,
    logger: () => {},
    errorHandler: (e) => console.warn("OCR", e),
  });
}

// Lit le texte d'une image (canvas). ligne: true → une seule ligne (titre).
export async function reconnaitre(image, { ligne = false } = {}) {
  const w = await demarrer();
  await w.setParameters({ tessedit_pageseg_mode: ligne ? "7" : "6", preserve_interword_spaces: "1" });
  const { data } = await w.recognize(image);
  return { texte: (data.text || "").replace(/\s+/g, " ").trim(), confiance: data.confidence ?? 0 };
}

export async function terminerOcr() {
  if (!travailleur) return;
  const w = await travailleur;
  travailleur = null;
  await w.terminate();
}
