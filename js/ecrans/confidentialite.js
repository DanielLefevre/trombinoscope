// Écran « Confidentialité » : vérifications, faux trombinoscopes, effacement total.
import * as db from "../db.js";
import { h, confirmer, toast } from "../ui.js";
import { aller } from "../routeur.js";

export async function confidentialite() {
  const ligne = (cle, texte) => h("li", { "data-v": cle }, h("span", { class: "etat" }, "…"), h("span", {}, texte));
  const verifs = h("ul", { class: "verifs" },
    ligne("installee", "Ouverte depuis l'écran d'accueil"),
    ligne("horsligne", "Prête à fonctionner hors connexion"),
    ligne("verrou", "Envoi de données bloqué"),
    ligne("stockage", "Stockage local durable"),
  );
  const detail = h("p", { class: "petit" });
  verifier(verifs, detail);

  async function effacer() {
    const ok = await confirmer("Tout effacer ?", "Toutes les classes, photos et progressions seront supprimées de l'iPhone.", "Tout effacer");
    if (ok) { await db.toutEffacer(); toast("Toutes les données sont effacées"); aller("#/"); }
  }

  return {
    titre: "Confidentialité",
    contenu: h("div", {},
      h("section", { class: "carte" },
        h("p", {}, "Les photos et les noms restent dans cet iPhone. L'app n'a pas le droit d'envoyer quoi que ce soit."),
        verifs, detail),
      h("section", { class: "carte alerte" },
        h("h2", {}, "⚠️ À savoir sur vos données"),
        h("ul", {},
          h("li", {}, "Elles n'existent que dans cet iPhone, dans l'espace de l'app."),
          h("li", {}, h("strong", {}, "Supprimer l'icône Trombino de l'écran d'accueil efface toutes les données"),
            " (classes, photos, progression). Pour mettre l'icône ailleurs, déplacez-la sans la supprimer."),
          h("li", {}, "Effacer l'historique et les données de sites dans Safari peut aussi les effacer."),
          h("li", {}, "Sauvegarde iCloud : une app web ne peut pas s'en exclure. Pour que rien n'y figure en clair, activez la ",
            h("strong", {}, "protection avancée des données"), " (Réglages → votre nom → iCloud) ou désactivez la sauvegarde iCloud."),
        )),
      h("section", { class: "carte" },
        h("h2", {}, "Faux trombinoscopes de test"),
        h("p", { class: "petit" }, "Documents fictifs. Ouvrez-en un, puis Partager → « Enregistrer dans Fichiers »."),
        h("ul", { class: "liens" },
          h("li", {}, h("a", { href: "demo/faux-trombi-4B.pdf", target: "_blank" }, "4B — 33 élèves, 2 pages")),
          h("li", {}, h("a", { href: "demo/faux-trombi-3A.pdf", target: "_blank" }, "3A — 27 élèves, noms sur 1 ou 2 lignes")),
          h("li", {}, h("a", { href: "demo/faux-trombi-5C-scanne.pdf", target: "_blank" }, "5C — 34 élèves, scanné (sans texte)")),
        )),
      h("button", { type: "button", class: "btn danger large", onclick: effacer }, "Effacer toutes les données"),
      h("p", { class: "petit centre" }, `Version ${self.VERSION}`),
    ),
    barre: [h("a", { class: "btn", href: "#/" }, "‹ Classes")],
  };
}

function marquer(racine, cle, ok, texte) {
  const li = racine.querySelector(`[data-v="${cle}"]`);
  li.firstChild.textContent = ok === null ? "➖" : ok ? "✅" : "⚠️";
  if (texte) li.lastChild.textContent = texte;
}

async function verifier(racine, detail) {
  const installee = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  marquer(racine, "installee", installee || null, installee ? null : "Pas ouverte depuis l'écran d'accueil");

  const enCache = "caches" in self && await caches.has("trombino-" + self.VERSION);
  marquer(racine, "horsligne", enCache, enCache ? null : "Mise en mémoire en cours… rouvrez l'app");

  // Tentative d'envoi vers une adresse inexistante : le verrou doit la bloquer avant toute sortie.
  let bloque = false;
  const ecoute = (ev) => { if (ev.violatedDirective.startsWith("connect-src")) bloque = true; };
  document.addEventListener("securitypolicyviolation", ecoute);
  try { await fetch("https://verification.invalid/", { method: "POST", body: "test" }); } catch (_) { /* attendu */ }
  await new Promise((r) => setTimeout(r, 300));
  document.removeEventListener("securitypolicyviolation", ecoute);
  marquer(racine, "verrou", bloque, bloque ? null : "Verrou non confirmé");

  let durable = await navigator.storage?.persisted?.();
  if (!durable && navigator.storage?.persist) durable = await navigator.storage.persist();
  marquer(racine, "stockage", durable || null, durable ? null : "Stockage local (durable une fois installée)");
  const est = await navigator.storage?.estimate?.();
  if (est) detail.textContent = `Espace utilisé sur l'iPhone : ${(est.usage / 1e6).toFixed(1)} Mo.`;
}
