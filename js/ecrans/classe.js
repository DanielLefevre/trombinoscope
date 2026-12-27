// Détail d'une classe : élèves, modification de la classe, suppression.
import * as db from "../db.js";
import { stats, trierEleves, pluriel, nomAffiche, estDu, PROGRESSION_ZERO, jourActuel } from "../modele.js";
import { quotasDuJour } from "../reglages.js";
import { anneePrecedente } from "./annee.js";
import { elevesSansPhoto } from "../photos.js";
import { h, photo, feuille, formulaire, confirmer, toast } from "../ui.js";
import { aller, rafraichir } from "../routeur.js";

export async function ecranClasse(id) {
  const c = await db.classe(id);
  if (!c) { aller("#/"); return null; }
  const eleves = trierEleves(await db.elevesDeClasse(id));
  const s = stats(eleves, jourActuel(), await quotasDuJour());

  async function menu() {
    const choix = await feuille({
      titre: c.nom,
      actions: [
        c.archive ? null : { texte: c.prioritaire ? "Ne plus apprendre en premier" : "⭐ Apprendre en premier", valeur: "priorite" },
        { texte: "Renommer la classe", valeur: "renommer" },
        c.archive ? { texte: "Réactiver la classe (à réviser)", valeur: "reactiver" } : { texte: "Archiver la classe", valeur: "archiver" },
        { texte: "Supprimer les élèves sans photo", valeur: "sansphoto" },
        { texte: "Remettre la progression à zéro", valeur: "zero" },
        { texte: "Supprimer la classe", valeur: "supprimer", style: "danger" },
      ].filter(Boolean),
    });
    if (choix === "priorite") {
      await db.enregistrerClasse({ ...c, prioritaire: !c.prioritaire });
      toast(c.prioritaire ? "Classe remise dans l'ordre normal" : "Ses élèves seront les premiers nouveaux présentés");
      rafraichir();
    } else if (choix === "renommer") {
      const v = await formulaire({
        titre: "Modifier la classe",
        champs: [
          { nom: "nom", libelle: "Classe", valeur: c.nom, aide: "4e B" },
          { nom: "prof", libelle: "Professeur principal", valeur: c.prof, aide: "Mme Dupont" },
        ],
      });
      if (v && v.nom) { await db.enregistrerClasse({ ...c, nom: v.nom, prof: v.prof }); rafraichir(); }
    } else if (choix === "archiver") {
      const v = await formulaire({ titre: "Archiver la classe", champs: [{ nom: "annee", libelle: "Année scolaire", valeur: anneePrecedente() }], valider: "Archiver" });
      if (v) { await db.archiverClasses([id], v.annee || anneePrecedente()); toast("Classe archivée : elle n'est plus révisée"); rafraichir(); }
    } else if (choix === "reactiver") {
      await db.archiverClasses([id], null); toast("Classe réactivée"); rafraichir();
    } else if (choix === "zero") {
      const ok = await confirmer("Remettre à zéro ?",
        `Les ${pluriel(eleves.length, "élève")} redeviendront des cartes nouvelles.`, "Remettre à zéro");
      if (ok) {
        await db.modifierEleves(eleves.map((e) => [e.id, PROGRESSION_ZERO]));
        toast("Progression remise à zéro"); rafraichir();
      }
    } else if (choix === "sansphoto") {
      const ids = await elevesSansPhoto(eleves);
      const concernes = eleves.filter((e) => ids.has(e.id));
      if (!concernes.length) { toast("Tous les élèves de cette classe ont une photo"); return; }
      const ok = await feuille({
        titre: `${pluriel(concernes.length, "élève")} sans photo`,
        message: "Case vide ou silhouette identique. Vérifiez la liste : ces élèves seront supprimés.",
        contenu: h("ul", { class: "grille mini-grille" }, concernes.map((e) =>
          h("li", {}, h("div", { class: "tuile" }, photo(e.photo, "vignette"), h("span", { class: "tuile-nom" }, nomAffiche(e)))))),
        actions: [{ texte: `Supprimer ces ${concernes.length} élèves`, style: "danger" }],
      });
      if (ok) { await db.supprimerEleves(concernes.map((e) => e.id)); toast(pluriel(concernes.length, "élève supprimé", "élèves supprimés")); rafraichir(); }
    } else if (choix === "supprimer") {
      const ok = await confirmer(`Supprimer ${c.nom} ?`,
        `La classe, ses ${pluriel(eleves.length, "photo")} et la progression seront effacées de l'iPhone.`);
      if (ok) { await db.supprimerClasse(id); toast("Classe supprimée"); aller("#/"); }
    }
  }

  const grille = h("ul", { class: "grille" }, eleves.map((e) =>
    h("li", {},
      h("a", { class: "tuile" + (estDu(e) && !c.archive ? " due" : ""), href: `#/eleve/${e.id}` },
        photo(e.photo, "vignette"),
        h("span", { class: "tuile-nom" }, nomAffiche(e)),
      ))));

  return {
    titre: c.nom,
    sousTitre: [c.prof, c.archive || (c.prioritaire ? "⭐ à apprendre en premier" : "")].filter(Boolean).join(" · "),
    contenu: h("div", {},
      h("p", { class: "petit infos" },
        `${pluriel(s.total, "élève")} · ${s.nouveaux} nouveaux · ${s.dus} à revoir · ${s.maitrises} maîtrisés`),
      c.archive ? h("p", { class: "avis" }, `Classe archivée (${c.archive}) : elle n'est plus révisée. ` +
        "Ses élèves retrouvés dans un nouveau trombinoscope rejoignent leur nouvelle classe. Modifier → Réactiver pour la réviser à nouveau.") : null,
      eleves.length ? grille : h("section", { class: "carte vide" }, h("p", {}, "Aucun élève dans cette classe.")),
    ),
    barre: [
      h("a", { class: "btn", href: "#/" }, "‹ Classes"),
      h("button", { type: "button", class: "btn", onclick: menu }, "Modifier"),
      c.archive ? null : h("button", {
        type: "button", class: "btn principal", disabled: !s.aReviser,
        onclick: () => aller(`#/seance/${id}`),
      }, "Réviser"),
    ].filter(Boolean),
  };
}
