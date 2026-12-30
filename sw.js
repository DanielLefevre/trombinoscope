/* Service worker : garde l'app en mémoire pour qu'elle marche hors connexion,
   et sert de second verrou de confidentialité. */
// IMPORTANT : ce numéro doit changer à chaque version (le même que dans js/version.js).
// Safari ne détecte une mise à jour de façon fiable que si ce fichier-ci change.
const VERSION = "1.5.1";
const CACHE = "trombino-" + VERSION;

// Fichiers de l'app (le programme seulement : aucune donnée d'élève ici).
const FICHIERS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/app.js",
  "js/db.js",
  "js/exemple.js",
  "js/modele.js",
  "js/photos.js",
  "js/reglages.js",
  "js/routeur.js",
  "js/sauvegarde.js",
  "js/seance.js",
  "js/sm2.js",
  "js/ui.js",
  "js/version.js",
  "js/ecrans/accueil.js",
  "js/ecrans/annee.js",
  "js/ecrans/apercu.js",
  "js/ecrans/classe.js",
  "js/ecrans/confidentialite.js",
  "js/ecrans/eleve.js",
  "js/ecrans/import.js",
  "js/ecrans/reglages.js",
  "js/ecrans/resultats.js",
  "js/ecrans/seance.js",
  "js/ecrans/statistiques.js",
  "js/import/enregistrer.js",
  "js/import/etat.js",
  "js/import/lecture.js",
  "js/import/ocr.js",
  "icons/icone-180.png",
  "icons/icone-192.png",
  "icons/icone-512.png",
  "vendor/pdfjs/pdf.min.mjs",
  "vendor/pdfjs/pdf.worker.min.mjs",
  "vendor/tesseract/fra-traineddata.js",
  "vendor/tesseract/tesseract-core-simd-lstm.wasm.js",
  "vendor/tesseract/tesseract.esm.min.js",
  "vendor/tesseract/worker.min.js",
  "demo/exemple/01.jpg",
  "demo/exemple/02.jpg",
  "demo/exemple/03.jpg",
  "demo/exemple/04.jpg",
  "demo/exemple/05.jpg",
  "demo/exemple/06.jpg",
  "demo/exemple/07.jpg",
  "demo/exemple/08.jpg",
  "demo/exemple/09.jpg",
  "demo/exemple/10.jpg",
  "demo/exemple/11.jpg",
  "demo/exemple/12.jpg",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS.map((f) => new Request(f, { cache: "reload" })))));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener("message", (e) => {
  if (e.data === "activer") self.skipWaiting();
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // SECOND VERROU : toute requête vers un autre site, ou qui envoie des données
  // (POST, PUT…), est refusée ici, quelle qu'en soit l'origine dans l'app.
  if (url.origin !== self.location.origin || req.method !== "GET") {
    e.respondWith(Response.error());
    return;
  }
  // Fichiers de l'app : d'abord la copie locale, sinon le réseau (lecture seule).
  e.respondWith((async () => {
    const enCache = await caches.match(req, { ignoreSearch: true });
    if (enCache) return enCache;
    try {
      return await fetch(req);
    } catch (err) {
      // Hors connexion : l'app s'ouvre quand même.
      if (req.mode === "navigate") {
        const accueil = await caches.match("index.html");
        if (accueil) return accueil;
      }
      throw err;
    }
  })());
});
