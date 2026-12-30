// Trombino — lancement : écrans, fonctionnement hors connexion, mises à jour.
import { demarrer } from "./routeur.js";
import { accueil } from "./ecrans/accueil.js";
import { ecranClasse } from "./ecrans/classe.js";
import { ecranEleve } from "./ecrans/eleve.js";
import { confidentialite } from "./ecrans/confidentialite.js";
import { ecranImport } from "./ecrans/import.js";
import { ecranApercu } from "./ecrans/apercu.js";
import { ecranSeance } from "./ecrans/seance.js";
import { ecranResultats } from "./ecrans/resultats.js";
import { ecranStatistiques } from "./ecrans/statistiques.js";
import { ecranReglages } from "./ecrans/reglages.js";

demarrer([
  [/^#\/?$/, accueil],
  [/^#\/classe\/([\w-]+)$/, ecranClasse],
  [/^#\/eleve\/([\w-]+)$/, ecranEleve],
  [/^#\/confidentialite$/, confidentialite],
  [/^#\/import$/, ecranImport],
  [/^#\/apercu$/, ecranApercu],
  [/^#\/seance\/([\w-]+)$/, ecranSeance],
  [/^#\/resultats$/, ecranResultats],
  [/^#\/statistiques$/, ecranStatistiques],
  [/^#\/reglages$/, ecranReglages],
]);

// Demande à l'iPhone de ne jamais effacer les données de lui-même.
navigator.storage?.persist?.();

// Hors connexion + bandeau « Nouvelle version disponible ».
async function serviceWorker() {
  if (!("serviceWorker" in navigator)) return;
  const bandeau = document.getElementById("maj");
  const reg = await navigator.serviceWorker.register("sw.js", { scope: "./", updateViaCache: "none" });
  const signaler = () => { if (reg.waiting && navigator.serviceWorker.controller) bandeau.hidden = false; };
  const suivre = () => reg.installing?.addEventListener("statechange", signaler);
  signaler();
  suivre(); // installation déjà commencée avant notre arrivée
  reg.addEventListener("updatefound", suivre);
  document.getElementById("maj-btn").addEventListener("click", () => reg.waiting?.postMessage("activer"));
  let recharge = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!recharge && !bandeau.hidden) { recharge = true; location.reload(); }
  });
  // Vérifie s'il existe une nouvelle version à chaque retour dans l'app.
  document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
}
serviceWorker().catch((e) => console.warn("Hors connexion indisponible", e));
