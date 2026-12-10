// Fiche d'un élève : photo, correction du nom, progression, suppression.
import * as db from "../db.js";
import { decrireProgression, nomAffiche, pluriel } from "../modele.js";
import { h, photo, confirmer, toast } from "../ui.js";
import { aller } from "../routeur.js";
import { REPONSES, texteIntervalle } from "../sm2.js";

const EMOJI = Object.fromEntries(REPONSES.map((r) => [r.cle, r]));

// Historique des révisions de l'élève (les plus récentes d'abord).
function historique(revisions) {
  if (!revisions.length) return null;
  const premieres = revisions.filter((r) => r.premiere);
  const oublis = premieres.filter((r) => r.reponse === "rate").length;
  const recentes = [...revisions].sort((a, b) => b.quand - a.quand).slice(0, 15);
  return h("section", { class: "carte" },
    h("h2", {}, "Historique"),
    h("p", {}, `${pluriel(premieres.length, "révision")} · oublié ${oublis} fois`),
    h("ul", { class: "historique" }, recentes.map((r) => {
      const rep = EMOJI[r.reponse];
      return h("li", {},
        h("span", { class: "hist-date" }, new Date(r.quand).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })),
        h("span", {}, `${rep?.emoji || ""} ${rep?.texte || r.reponse}`, r.premiere ? "" : " 🔄"),
        h("span", { class: "petit" }, r.reponse === "rate" ? "" : `→ ${texteIntervalle(r.ivlApres)}`));
    })));
}

export async function ecranEleve(id) {
  const e = await db.eleve(id);
  if (!e) { aller("#/"); return null; }
  const [c, revisions] = await Promise.all([db.classe(e.classeId), db.revisionsDeLEleve(id)]);
  const retour = `#/classe/${e.classeId}`;

  const prenom = h("input", { class: "champ", type: "text", value: e.prenom, autocomplete: "off", autocapitalize: "words", spellcheck: "false" });
  const nom = h("input", { class: "champ", type: "text", value: e.nom, autocomplete: "off", autocapitalize: "characters", spellcheck: "false" });

  async function enregistrer() {
    const p = prenom.value.trim(), n = nom.value.trim();
    if (!p && !n) { toast("Indiquez au moins un prénom ou un nom"); return; }
    await db.modifierEleve(e.id, { prenom: p, nom: n });
    toast("Enregistré");
    aller(retour);
  }

  async function supprimer() {
    const ok = await confirmer(`Supprimer ${nomAffiche(e)} ?`, "Sa photo et sa progression seront effacées de l'iPhone.");
    if (ok) { await db.supprimerEleve(e.id); toast("Élève supprimé"); aller(retour); }
  }

  return {
    titre: nomAffiche(e),
    sousTitre: c?.nom,
    contenu: h("div", {},
      h("div", { class: "fiche-photo" }, photo(e.photo, "grande")),
      h("section", { class: "carte formulaire" },
        h("label", {}, h("span", {}, "Prénom"), prenom),
        h("label", {}, h("span", {}, "Nom"), nom),
      ),
      h("section", { class: "carte" },
        h("h2", {}, "Progression"),
        h("p", {}, decrireProgression(e)),
        e.vu ? h("p", { class: "petit" }, `Intervalle actuel : ${e.ivl} j · réussites d'affilée : ${e.rep}`) : null,
      ),
      historique(revisions),
      h("button", { type: "button", class: "btn danger large", onclick: supprimer }, "Supprimer cet élève"),
    ),
    barre: [
      h("a", { class: "btn", href: retour }, "‹ Retour"),
      h("button", { type: "button", class: "btn principal", onclick: enregistrer }, "Enregistrer"),
    ],
  };
}
