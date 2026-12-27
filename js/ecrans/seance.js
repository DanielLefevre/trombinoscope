// Écran « Séance » : photo → toucher pour révéler le nom → 4 réponses avec le prochain intervalle.
import * as db from "../db.js";
import { jourActuel, nomAffiche, pluriel, progression } from "../modele.js";
import { REPONSES, texteIntervalle } from "../sm2.js";
import { creerSeance, carteCourante, enRepassage, estFinie, repondre, apercuReponse, instantane, restaurer, retirerCarte } from "../seance.js";
import { h, photo, confirmer, toast, feuille } from "../ui.js";
import { aller } from "../routeur.js";
import { quotasDuJour } from "../reglages.js";

// Remplace le contenu d'un élément en ignorant les éléments absents.
const remplir = (el, ...enfants) => el.replaceChildren(...enfants.filter((x) => x != null && x !== false));

// Photo remplacée par un import et pas encore revue depuis.
const nouvellePhoto = (e) => e.photoChangeeLe && (!e.revuLe || e.revuLe < e.photoChangeeLe);

// Dernier bilan, pour l'écran Résultats.
export let dernierBilan = null;

export async function ecranSeance(portee) {
  const tout = portee === "tout";
  const classes = new Map((await db.listeClasses()).map((c) => [c.id, c]));
  if (!tout && (!classes.has(portee) || classes.get(portee).archive)) { aller("#/"); return null; }
  const eleves = tout ? await db.elevesActifs() : await db.elevesDeClasse(portee);
  const jour = jourActuel();
  const quotas = await quotasDuJour(jour);
  const prioritaires = new Set([...classes.values()].filter((c) => c.prioritaire).map((c) => c.id));
  const s = creerSeance(eleves, jour, { nouvelles: quotas.nouveaux, revisions: quotas.revisions, prioritaires });
  const titre = tout ? "Toutes les classes" : classes.get(portee).nom;
  const retour = tout ? "#/" : `#/classe/${portee}`;

  if (!s.total) {
    return {
      titre: "Séance", sousTitre: titre,
      contenu: h("section", { class: "carte vide" }, h("p", { class: "grand" }, "🎉"), h("h2", {}, "Rien à réviser aujourd'hui"),
        h("p", {}, "Revenez demain !"),
        h("p", { class: "petit" }, `Limites du jour : ${quotas.reglages.nouveauxParJour} nouveaux, ${quotas.reglages.revisionsParJour} révisions`,
          h("br"), h("a", { href: "#/reglages" }, "Modifier dans ⚙️ Réglages"))),
      barre: [h("a", { class: "btn principal", href: retour }, "Retour")],
    };
  }

  // Éléments de l'écran
  const compteur = h("span", { class: "compteur" });
  const jauge = h("div", { class: "jauge" }, h("div"));
  const zonePhoto = h("button", { type: "button", class: "zone-photo", "aria-label": "Afficher le prénom" });
  const zoneNom = h("div", { class: "zone-nom" });
  const bas = h("div", { class: "zone-bas" });
  let occupe = false;
  const historique = []; // pour « ↶ Annuler » : état de la séance et de l'élève avant chaque réponse

  function terminer(fini) {
    dernierBilan = { portee, titre, retour, fini, total: s.total, reussis: s.reussis.size,
      premieres: s.premieres, rates: [...s.rates].map((id) => s.cartes.get(id)), duree: Date.now() - s.debut };
    aller("#/resultats");
  }

  async function quitter() {
    const ok = await confirmer("Terminer la séance ?", "Vos réponses sont déjà enregistrées.", "Terminer");
    if (ok) terminer(false);
  }

  // Menu ⋯ (toujours accessible, même pendant le choix d'une réponse).
  async function menu() {
    const e = carteCourante(s);
    const choix = await feuille({
      titre: "Séance",
      actions: [
        e ? { texte: `Supprimer ${nomAffiche(e)}`, valeur: "supprimer", style: "danger" } : null,
        { texte: "Terminer la séance", valeur: "terminer" },
      ].filter(Boolean),
    });
    if (choix === "terminer") terminer(s.reussis.size === s.total);
    if (choix === "supprimer") {
      const ok = await confirmer(`Supprimer ${nomAffiche(e)} ?`,
        "Par exemple un élève sans photo. Sa fiche et sa progression seront effacées de l'iPhone.");
      if (!ok) return;
      try {
        await db.supprimerEleve(e.id);
      } catch (err) {
        console.error(err);
        toast("La suppression n'a pas pu être enregistrée.");
        return;
      }
      retirerCarte(s, e.id);
      historique.length = 0;
      toast("Élève supprimé");
      if (estFinie(s)) terminer(true); else afficherCarte();
    }
  }

  function majProgression() {
    const n = s.reussis.size;
    compteur.textContent = `${enRepassage(s) ? "🔄" : "✓"} ${n} / ${s.total}`;
    compteur.classList.toggle("repassage", enRepassage(s));
    jauge.firstChild.style.width = `${Math.round((n / s.total) * 100)}%`;
  }

  function afficherCarte() {
    const e = carteCourante(s);
    majProgression();
    remplir(zonePhoto, photo(e.photo, "photo-seance"),
      enRepassage(s) ? h("span", { class: "etiquette" }, "🔄 Repassage") : null,
      s.nouvelles.has(e.id) && !s.premieres.has(e.id) ? h("span", { class: "etiquette nouveau" }, "Nouveau")
        : nouvellePhoto(e) && !enRepassage(s) ? h("span", { class: "etiquette nouveau" }, "📷 Nouvelle photo") : null);
    remplir(zoneNom, h("p", { class: "indice" }, "Son prénom ?"));
    zonePhoto.disabled = false;
    remplir(bas,
      h("button", { type: "button", class: "btn", onclick: quitter }, "Terminer"),
      historique.length ? h("button", { type: "button", class: "btn annuler", onclick: annuler, "aria-label": "Annuler la dernière réponse" }, "↶") : null,
      h("button", { type: "button", class: "btn principal", onclick: reveler }, "Afficher le prénom"),
    );
  }

  function reveler() {
    if (zonePhoto.disabled) return;
    zonePhoto.disabled = true;
    const e = carteCourante(s);
    remplir(zoneNom, 
      tout ? h("p", { class: "nom-classe" }, classes.get(e.classeId)?.nom || "") : null,
      h("p", { class: "nom-prenom" }, e.prenom || nomAffiche(e)),
      e.prenom && e.nom ? h("p", { class: "nom-famille" }, e.nom) : null,
      h("p", { class: "petit" }, "La note porte sur le prénom."),
    );
    bas.replaceChildren(h("div", { class: "reponses" }, REPONSES.map((r) =>
      h("button", { type: "button", class: `reponse ${r.cle}`, onclick: () => choisir(r.cle) },
        h("span", { class: "emoji" }, r.emoji),
        h("span", { class: "libelle" }, r.texte),
        h("span", { class: "intervalle" }, r.cle === "rate" ? "↻ bientôt" : texteIntervalle(apercuReponse(s, r.cle).ivl)),
      ))));
  }

  async function choisir(cle) {
    if (occupe) return;
    occupe = true;
    const copie = { etat: instantane(s), eleve: carteCourante(s) };
    try {
      // Seule la progression est enregistrée (jamais la photo) ; tout de suite, pour ne rien perdre si on quitte.
      const id = copie.eleve.id;
      const premiere = !s.premieres.has(id);
      const maj = repondre(s, cle);
      // Progression + ligne du journal (pour les statistiques), en une seule opération.
      copie.numero = await db.enregistrerReponse(id, progression(maj), {
        eleveId: id, classeId: maj.classeId, jour: s.jour, quand: Date.now(), reponse: cle,
        premiere, nouveau: s.nouvelles.has(id), ivlAvant: copie.eleve.ivl, ivlApres: maj.ivl,
      });
      historique.push(copie);
      if (historique.length > 20) historique.shift();
    } catch (e) {
      console.error(e);
      restaurer(s, copie.etat);
      toast(e?.name === "QuotaExceededError"
        ? "Espace insuffisant sur l'iPhone : la réponse n'a pas été enregistrée."
        : "La réponse n'a pas pu être enregistrée. Réessayez, ou ⋯ → Terminer.");
      return;
    } finally {
      occupe = false;
    }
    if (estFinie(s)) terminer(true); else afficherCarte();
  }

  async function annuler() {
    const copie = historique.pop();
    if (!copie || occupe) return;
    occupe = true;
    try {
      // L'élève retrouve sa progression d'avant ; la ligne du journal est effacée.
      await db.annulerReponse(copie.eleve.id, progression(copie.eleve), copie.numero);
      restaurer(s, copie.etat);
      toast("Dernière réponse annulée");
    } catch (e) {
      console.error(e);
      historique.push(copie);
      toast("L'annulation n'a pas pu être enregistrée.");
    } finally {
      occupe = false;
    }
    afficherCarte();
  }

  zonePhoto.addEventListener("click", reveler);
  afficherCarte();

  return {
    titre: titre, compact: true,
    actionHaut: h("button", { type: "button", class: "btn-rond", onclick: menu, "aria-label": "Menu de la séance" }, "⋯"),
    contenu: h("div", { class: "seance" }, h("div", { class: "progression" }, jauge, compteur), zonePhoto, zoneNom),
    barre: [bas],
  };
}
