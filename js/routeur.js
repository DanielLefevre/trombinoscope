// Navigation entre les écrans (adresse après le « # »). Les boutons de retour sont en bas, à portée de pouce.
import { h, nouvelEcranPhotos } from "./ui.js";

let routes = [];
let numero = 0;

export function demarrer(r) {
  routes = r;
  addEventListener("hashchange", () => afficher(false));
  afficher(false);
}

export function aller(adresse) {
  if (location.hash === adresse) afficher(false);
  else location.hash = adresse;
}

export const rafraichir = () => afficher(true);

async function afficher(garderDefilement) {
  const n = ++numero;
  const adresse = location.hash || "#/";
  const route = routes.find(([motif]) => motif.test(adresse));
  if (!route) { aller("#/"); return; }
  const liberer = nouvelEcranPhotos();
  let ecran;
  try {
    ecran = await route[1](...adresse.match(route[0]).slice(1).map(decodeURIComponent));
  } catch (e) {
    console.error(e);
    ecran = {
      titre: "Oups",
      contenu: h("section", { class: "carte" }, h("p", {}, "Une erreur est survenue :"), h("p", { class: "petit" }, String(e?.message || e))),
      barre: [h("a", { class: "btn", href: "#/" }, "‹ Classes")],
    };
  }
  if (n !== numero || !ecran) return;
  const defilement = scrollY;
  document.getElementById("app").replaceChildren(
    h("header", { class: "barre-haut" + (ecran.compact ? " compact" : "") },
      h("div", { class: "titres" },
        h("h1", {}, ecran.titre),
        ecran.sousTitre ? h("p", { class: "sous-titre" }, ecran.sousTitre) : null),
      ecran.actionHaut || null),
    h("main", { class: "contenu" }, ecran.contenu),
    ...(ecran.barre?.length ? [h("nav", { class: "barre-bas" }, ecran.barre)] : []),
  );
  document.title = ecran.titre === "Trombino" ? "Trombino" : `${ecran.titre} — Trombino`;
  scrollTo(0, garderDefilement ? defilement : 0);
  liberer();
}
