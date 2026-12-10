// Outils d'interface : création d'éléments, photos, fenêtres en bas d'écran, messages.

import { enBlob } from "./photos.js";

// h("div", { class: "x", onclick: fn }, enfant1, enfant2…) — le texte est toujours inséré tel quel (jamais interprété).
export function h(tag, attrs = {}, ...enfants) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of enfants.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

// Photos : adresses temporaires en mémoire, libérées à chaque changement d'écran.
let urls = [];
export function urlPhoto(blob) {
  if (!blob) return "";
  const u = URL.createObjectURL(blob);
  urls.push(u);
  return u;
}
// Démarre un nouvel écran ; renvoie une fonction qui libère les photos de l'écran précédent.
export function nouvelEcranPhotos() {
  const anciennes = urls;
  urls = [];
  return () => { for (const u of anciennes) URL.revokeObjectURL(u); };
}
// Affiche une photo (données stockées ou Blob). Si elle est absente ou illisible : silhouette grise.
export function photo(donnees, classe = "photo") {
  const vide = () => h("div", { class: classe + " photo-vide", "aria-label": "Pas de photo" }, "👤");
  const blob = enBlob(donnees);
  if (!blob) return vide();
  const img = h("img", { class: classe, src: urlPhoto(blob), alt: "" });
  img.addEventListener("error", () => img.replaceWith(vide()), { once: true });
  return img;
}

// Fenêtre en bas d'écran avec des choix. Renvoie la valeur du choix, ou null si annulé.
// contenu peut être une fonction (fermer) => élément, pour fermer la fenêtre depuis son contenu.
export function feuille({ titre, message, actions = [], annuler = "Annuler", contenu = null }) {
  return new Promise((resoudre) => {
    const fermer = (valeur) => {
      fond.classList.remove("visible");
      setTimeout(() => fond.remove(), 200);
      resoudre(valeur);
    };
    const panneau = h("div", { class: "feuille", role: "dialog", "aria-modal": "true" },
      titre && h("h3", {}, titre),
      message && h("p", { class: "petit" }, message),
      typeof contenu === "function" ? contenu(fermer) : contenu,
      h("div", { class: "feuille-actions" },
        actions.map((a) => h("button", {
          type: "button", class: "btn " + (a.style || ""),
          onclick: () => fermer(a.valeur !== undefined ? a.valeur : true),
        }, a.texte)),
        annuler && h("button", { type: "button", class: "btn", onclick: () => fermer(null) }, annuler),
      ),
    );
    const fond = h("div", { class: "fond", onclick: (ev) => { if (ev.target === fond) fermer(null); } }, panneau);
    document.body.append(fond);
    requestAnimationFrame(() => fond.classList.add("visible"));
  });
}

// Petit formulaire dans une fenêtre en bas d'écran. Renvoie { nom: valeur… } ou null.
export async function formulaire({ titre, champs, valider = "Enregistrer" }) {
  const entrees = champs.map((c) => h("input", {
    class: "champ", type: c.type || "text", value: c.valeur || "", placeholder: c.aide || "",
    autocomplete: "off", autocapitalize: c.type === "password" ? "none" : c.majuscules ? "characters" : "words", spellcheck: "false",
  }));
  const contenu = h("div", { class: "formulaire" },
    champs.map((c, i) => h("label", {}, h("span", {}, c.libelle), entrees[i])));
  const ok = await feuille({ titre, contenu, actions: [{ texte: valider, style: "principal" }] });
  if (!ok) return null;
  return Object.fromEntries(champs.map((c, i) => [c.nom, c.type === "password" ? entrees[i].value : entrees[i].value.trim()]));
}

export const confirmer = (titre, message, texte = "Supprimer") =>
  feuille({ titre, message, actions: [{ texte, style: "danger" }] });

export function toast(message) {
  const t = h("div", { class: "toast", role: "status" }, message);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add("visible"));
  setTimeout(() => { t.classList.remove("visible"); setTimeout(() => t.remove(), 300); }, 1800);
}
