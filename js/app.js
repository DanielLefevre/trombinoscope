// Trombino — étape 0 : installation, hors connexion, verrou de confidentialité.
const $ = (s) => document.querySelector(s);

function marquer(cle, ok, texte) {
  const li = document.querySelector(`[data-v="${cle}"]`);
  if (!li) return;
  li.querySelector(".etat").textContent = ok === null ? "➖" : ok ? "✅" : "⚠️";
  if (texte) li.lastChild.textContent = " " + texte;
}

$("#version").textContent = self.VERSION;

// 1. Ouverte depuis l'écran d'accueil ?
const installee = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
marquer("installee", installee ? true : null,
  installee ? "Ouverte depuis l'écran d'accueil" : "Pas encore sur l'écran d'accueil (Partager → Sur l'écran d'accueil)");

// 2. Hors connexion : service worker installé et fichiers en mémoire.
async function preparerHorsLigne() {
  if (!("serviceWorker" in navigator)) { marquer("horsligne", false, "Hors connexion impossible sur ce navigateur"); return; }
  try {
    const reg = await navigator.serviceWorker.register("sw.js", { scope: "./" });
    const signalerMaj = () => { if (reg.waiting && navigator.serviceWorker.controller) $("#maj").hidden = false; };
    signalerMaj();
    reg.addEventListener("updatefound", () => {
      reg.installing?.addEventListener("statechange", signalerMaj);
    });
    $("#maj-btn").addEventListener("click", () => reg.waiting?.postMessage("activer"));
    let recharge = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!recharge && $("#maj").hidden === false) { recharge = true; location.reload(); }
    });
    await navigator.serviceWorker.ready;
    const ok = await caches.has("trombino-" + self.VERSION);
    marquer("horsligne", ok, ok ? "Prête à fonctionner hors connexion" : "Mise en mémoire en cours… rouvrez l'app");
  } catch (e) {
    marquer("horsligne", false, "Hors connexion indisponible (" + e.message + ")");
  }
}

// 3. Verrou : on tente un envoi vers une adresse qui n'existe pas (.invalid).
//    Le verrou doit l'arrêter AVANT toute sortie (violation de la règle de sécurité).
async function verifierVerrou() {
  let bloqueParRegle = false;
  const ecoute = (ev) => { if (ev.violatedDirective.startsWith("connect-src")) bloqueParRegle = true; };
  document.addEventListener("securitypolicyviolation", ecoute);
  try {
    await fetch("https://verification.invalid/", { method: "POST", body: "test" });
  } catch (_) { /* attendu */ }
  await new Promise((r) => setTimeout(r, 300));
  document.removeEventListener("securitypolicyviolation", ecoute);
  marquer("verrou", bloqueParRegle, bloqueParRegle ? "Envoi de données bloqué" : "Verrou non confirmé");
}

// 4. Stockage durable (l'iPhone ne doit pas effacer les données de lui-même).
async function verifierStockage() {
  if (!navigator.storage) { marquer("stockage", false, "Stockage local indisponible"); return; }
  let durable = await navigator.storage.persisted?.();
  if (!durable && navigator.storage.persist) durable = await navigator.storage.persist();
  marquer("stockage", durable ? true : null,
    durable ? "Stockage local durable" : "Stockage local (durable une fois installée sur l'écran d'accueil)");
  const est = await navigator.storage.estimate?.();
  if (est) $("#stockage-detail").textContent =
    `Espace utilisé : ${(est.usage / 1e6).toFixed(1)} Mo sur l'iPhone.`;
}

preparerHorsLigne();
verifierVerrou();
verifierStockage();
