// Écran « Résultats » : bilan de la séance, élèves à retravailler, suite.
import * as db from "../db.js";
import { jourActuel, stats, estDu, nomAffiche, pluriel } from "../modele.js";
import { REPONSES } from "../sm2.js";
import { h, photo } from "../ui.js";
import { aller } from "../routeur.js";
import { quotasDuJour } from "../reglages.js";
import { dernierBilan } from "./seance.js";

export async function ecranResultats() {
  const b = dernierBilan;
  if (!b) { aller("#/"); return null; }

  const premieres = [...b.premieres.values()];
  const revises = premieres.length;
  const duPremierCoup = premieres.filter((c) => c !== "rate").length;
  const taux = revises ? Math.round((duPremierCoup / revises) * 100) : 0;
  const minutes = Math.max(1, Math.round(b.duree / 60000));

  const eleves = b.portee === "tout" ? await db.elevesActifs() : await db.elevesDeClasse(b.portee);
  const quotas = await quotasDuJour();
  const restant = stats(eleves, jourActuel(), quotas);
  const demain = eleves.filter((e) => estDu(e, jourActuel() + 1)).length;

  const titre = b.fini ? (taux >= 80 ? "Excellent !" : taux >= 50 ? "Bien joué !" : "Séance terminée") : "Séance interrompue";
  const emoji = b.fini ? (taux >= 80 ? "🏆" : taux >= 50 ? "🎉" : "💪") : "⏸";

  return {
    titre: "Résultats", sousTitre: b.titre,
    contenu: h("div", {},
      h("section", { class: "carte vide bilan" },
        h("p", { class: "grand" }, emoji),
        h("h2", {}, titre),
        h("p", {}, `${pluriel(revises, "élève révisé", "élèves révisés")} en ${pluriel(minutes, "minute")}` +
          (b.fini ? "" : ` · ${b.reussis} sur ${b.total} réussis`)),
        revises ? h("p", { class: "taux" }, `${taux} %`, h("span", { class: "petit" }, " réussis du premier coup")) : null,
        h("div", { class: "repartition" }, REPONSES.map((r) =>
          h("div", { class: `case-rep ${r.cle}` },
            h("span", { class: "emoji" }, r.emoji),
            h("strong", {}, String(premieres.filter((c) => c === r.cle).length)),
            h("span", { class: "petit" }, r.texte)))),
      ),
      b.rates.length ? h("h2", { class: "section" }, "À retravailler") : null,
      b.rates.length ? h("ul", { class: "grille" }, b.rates.map((e) =>
        h("li", {}, h("div", { class: "tuile" }, photo(e.photo, "vignette"), h("span", { class: "tuile-nom" }, nomAffiche(e)))))) : null,
      h("section", { class: "carte" },
        h("h2", {}, "Et ensuite ?"),
        h("p", {}, restant.aReviser
          ? `Encore ${pluriel(restant.aReviser, "carte disponible", "cartes disponibles")} aujourd'hui.`
          : restant.nouveaux || restant.dus
            ? "Limite du jour atteinte : la suite demain."
            : "Tout est à jour pour aujourd'hui."),
        h("p", { class: "petit" }, `Aujourd'hui : ${quotas.faits.nouveaux}/${quotas.reglages.nouveauxParJour} nouveaux · ${quotas.faits.revisions}/${quotas.reglages.revisionsParJour} révisions`),
        h("p", { class: "petit" }, demain ? `Demain : ${pluriel(demain, "carte", "cartes")} à revoir.` : "Rien de prévu demain.")),
    ),
    barre: [
      h("a", { class: "btn", href: b.retour }, "Terminer"),
      restant.aReviser ? h("a", { class: "btn principal", href: `#/seance/${b.portee}` }, "Continuer") : null,
    ].filter(Boolean),
  };
}
