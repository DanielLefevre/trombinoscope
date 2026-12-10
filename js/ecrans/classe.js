// Détail d'une classe : élèves, modification de la classe, suppression.
import * as db from "../db.js";
import { stats, trierEleves, pluriel, nomAffiche, estDu } from "../modele.js";
import { h, photo, feuille, formulaire, confirmer, toast } from "../ui.js";
import { aller, rafraichir } from "../routeur.js";

export async function ecranClasse(id) {
  const c = await db.classe(id);
  if (!c) { aller("#/"); return null; }
  const eleves = trierEleves(await db.elevesDeClasse(id));
  const s = stats(eleves);

  async function menu() {
    const choix = await feuille({
      titre: c.nom,
      actions: [
        { texte: "Renommer la classe", valeur: "renommer" },
        { texte: "Remettre la progression à zéro", valeur: "zero" },
        { texte: "Supprimer la classe", valeur: "supprimer", style: "danger" },
      ],
    });
    if (choix === "renommer") {
      const v = await formulaire({
        titre: "Modifier la classe",
        champs: [
          { nom: "nom", libelle: "Classe", valeur: c.nom, aide: "4e B" },
          { nom: "prof", libelle: "Professeur principal", valeur: c.prof, aide: "Mme Dupont" },
        ],
      });
      if (v && v.nom) { await db.enregistrerClasse({ ...c, nom: v.nom, prof: v.prof }); rafraichir(); }
    } else if (choix === "zero") {
      const ok = await confirmer("Remettre à zéro ?",
        `Les ${pluriel(eleves.length, "élève")} redeviendront des cartes nouvelles.`, "Remettre à zéro");
      if (ok) {
        await db.enregistrerEleves(eleves.map((e) => ({ ...e, vu: false, rep: 0, ef: 2.5, ivl: 0, due: null })));
        toast("Progression remise à zéro"); rafraichir();
      }
    } else if (choix === "supprimer") {
      const ok = await confirmer(`Supprimer ${c.nom} ?`,
        `La classe, ses ${pluriel(eleves.length, "photo")} et la progression seront effacées de l'iPhone.`);
      if (ok) { await db.supprimerClasse(id); toast("Classe supprimée"); aller("#/"); }
    }
  }

  const grille = h("ul", { class: "grille" }, eleves.map((e) =>
    h("li", {},
      h("a", { class: "tuile" + (estDu(e) ? " due" : ""), href: `#/eleve/${e.id}` },
        photo(e.photo, "vignette"),
        h("span", { class: "tuile-nom" }, nomAffiche(e)),
      ))));

  return {
    titre: c.nom,
    sousTitre: c.prof,
    contenu: h("div", {},
      h("p", { class: "petit infos" },
        `${pluriel(s.total, "élève")} · ${s.nouveaux} nouveaux · ${s.dus} à revoir · ${s.maitrises} maîtrisés`),
      eleves.length ? grille : h("section", { class: "carte vide" }, h("p", {}, "Aucun élève dans cette classe.")),
    ),
    barre: [
      h("a", { class: "btn", href: "#/" }, "‹ Classes"),
      h("button", { type: "button", class: "btn", onclick: menu }, "Modifier"),
      h("button", {
        type: "button", class: "btn principal", disabled: !s.aReviser,
        onclick: () => toast("La révision arrive à l'étape 3"),
      }, "Réviser"),
    ],
  };
}
