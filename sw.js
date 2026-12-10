/* Service worker : garde l'app en mémoire pour qu'elle marche hors connexion,
   et sert de second verrou de confidentialité. */
importScripts("js/version.js");
const CACHE = "trombino-" + self.VERSION;

// Fichiers de l'app (le programme seulement : aucune donnée d'élève ici).
const FICHIERS = [
  "./",
  "index.html",
  "manifest.webmanifest",
  "css/app.css",
  "js/version.js",
  "js/app.js",
  "icons/icone-180.png",
  "icons/icone-192.png",
  "icons/icone-512.png",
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
    if (req.mode === "navigate") {
      const accueil = await caches.match("index.html");
      if (accueil) return accueil;
    }
    return fetch(req);
  })());
});
