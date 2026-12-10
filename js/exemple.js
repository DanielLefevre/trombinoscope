// Classe d'exemple FICTIVE (visages dessinés, noms inventés) pour essayer l'app sans PDF.
import * as db from "./db.js";
import { nouvelleClasse, nouvelEleve, jourActuel } from "./modele.js";

const NOMS = [
  ["ARMANCOURT", "Léna"], ["BELLEFONTE", "Hugo"], ["CASTELVIEL", "Maëlys"], ["DORVALLIER", "Noam"],
  ["ESPÉRANDIEU", "Clémence"], ["FLORIMONT", "Aurèle"], ["GALVANDRE", "Sixtine"], ["HERBEVILLE", "Tristan"],
  ["IRIBARNÉ", "Louna"], ["JOLIBOIS", "Valentin"], ["KERVELLEC", "Apolline"], ["LUSSIGNAC", "Évan"],
];

// Charge une image de l'app et la transforme en photo stockable (sans aucune requête réseau sortante).
function imageEnBlob(src) {
  return new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement("canvas");
      cv.width = img.naturalWidth; cv.height = img.naturalHeight;
      cv.getContext("2d").drawImage(img, 0, 0);
      cv.toBlob((b) => (b ? ok(b) : ko(new Error("Photo illisible"))), "image/jpeg", 0.85);
    };
    img.onerror = () => ko(new Error("Image introuvable : " + src));
    img.src = src;
  });
}

export async function chargerExemple() {
  const c = nouvelleClasse({ nom: "6e D (exemple)", prof: "M. EXEMPLE" });
  const jour = jourActuel();
  const eleves = await Promise.all(NOMS.map(async ([nom, prenom], i) => {
    const e = nouvelEleve({ classeId: c.id, nom, prenom, photo: await imageEnBlob(`demo/exemple/${String(i + 1).padStart(2, "0")}.jpg`) });
    // Quelques élèves déjà « en cours », pour voir les statistiques.
    if (i < 3) Object.assign(e, { vu: true, rep: 1, ivl: 1, due: jour });                // à revoir aujourd'hui
    else if (i < 5) Object.assign(e, { vu: true, rep: 4, ivl: 30, ef: 2.6, due: jour + 12 }); // maîtrisés
    return e;
  }));
  await db.enregistrerClasseEtEleves(c, eleves);
}
