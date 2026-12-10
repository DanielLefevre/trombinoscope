// Écran d'accueil : cartes à réviser, liste des classes, « Tout réviser ».
import * as db from "../db.js";
import { stats, trierClasses, pluriel, NOUVELLES_PAR_SEANCE } from "../modele.js";
import { h, photo, toast } from "../ui.js";
import { chargerExemple } from "../exemple.js";
import { aller } from "../routeur.js";

export async function accueil() {
  const classes = trierClasses(await db.listeClasses());
  const eleves = await db.tousEleves();
  const parClasse = new Map(classes.map((c) => [c.id, []]));
  for (const e of eleves) parClasse.get(e.classeId)?.push(e);
  const global = stats(eleves);

  const bientot = () => toast("La révision arrive à l'étape 3");
  const importer = () => toast("L'import des PDF arrive à l'étape 2");

  if (!classes.length) {
    return {
      titre: "Trombino",
      actionHaut: h("a", { class: "btn-rond", href: "#/confidentialite", "aria-label": "Confidentialité" }, "🔒"),
      contenu: h("div", {},
        h("section", { class: "carte vide" },
          h("p", { class: "grand" }, "📷"),
          h("h2", {}, "Aucune classe"),
          h("p", {}, "Importez le trombinoscope PDF d'une classe pour commencer."),
          h("p", { class: "petit" }, "Pour essayer tout de suite, chargez une classe d'exemple fictive."),
          h("button", {
            type: "button", class: "btn",
            onclick: async (ev) => { ev.target.disabled = true; await chargerExemple(); toast("Classe d'exemple ajoutée"); aller("#/"); },
          }, "Charger la classe d'exemple"),
        ),
      ),
      barre: [h("button", { type: "button", class: "btn principal", onclick: importer }, "Importer un PDF")],
    };
  }

  const resume = h("section", { class: "carte resume" },
    h("div", { class: "chiffre" }, String(global.aReviser)),
    h("div", {},
      h("div", { class: "resume-titre" }, global.aReviser > 1 ? "cartes à réviser" : "carte à réviser"),
      h("div", { class: "petit" },
        `${pluriel(global.dus, "à revoir", "à revoir")} · ${Math.min(NOUVELLES_PAR_SEANCE, global.nouveaux)} nouvelles sur ${global.nouveaux}`),
    ),
  );

  const liste = h("ul", { class: "liste" }, classes.map((c) => {
    const el = parClasse.get(c.id);
    const s = stats(el);
    const apercu = el.slice(0, 3);
    return h("li", {},
      h("a", { class: "ligne", href: `#/classe/${c.id}` },
        h("div", { class: "pile" }, apercu.map((e) => photo(e.photo, "mini"))),
        h("div", { class: "ligne-texte" },
          h("div", { class: "ligne-titre" }, c.nom),
          h("div", { class: "petit" }, [c.prof, pluriel(s.total, "élève")].filter(Boolean).join(" · ")),
        ),
        s.aReviser ? h("span", { class: "pastille" }, String(s.aReviser)) : h("span", { class: "coche" }, "✓"),
        h("span", { class: "chevron" }, "›"),
      ));
  }));

  return {
    titre: "Trombino",
    actionHaut: h("a", { class: "btn-rond", href: "#/confidentialite", "aria-label": "Confidentialité" }, "🔒"),
    contenu: h("div", {}, resume, h("h2", { class: "section" }, "Classes"), liste),
    barre: [
      h("button", { type: "button", class: "btn", onclick: importer }, "Importer"),
      h("button", { type: "button", class: "btn principal", disabled: !global.aReviser, onclick: bientot }, "Tout réviser"),
    ],
  };
}
