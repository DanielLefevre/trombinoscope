// Écran d'accueil : cartes à réviser, liste des classes, « Tout réviser ».
import * as db from "../db.js";
import { stats, trierClasses, pluriel, jourActuel } from "../modele.js";
import { quotasDuJour } from "../reglages.js";
import { h, photo, toast } from "../ui.js";
import { chargerExemple } from "../exemple.js";
import { aller } from "../routeur.js";
import { boutonChoisirPdf } from "./import.js";
import { boutonRestaurer } from "./reglages.js";

// Limite du jour atteinte alors qu'il reste des cartes : on le dit (et où la changer).
function limiteAtteinte(g, q) {
  const msgs = [];
  if (g.dus > g.dusAujourdhui) msgs.push(`${g.dus - g.dusAujourdhui} révisions reportées (limite de ${q.reglages.revisionsParJour}/jour)`);
  if (g.nouveaux && !q.nouveaux) msgs.push(`limite de ${q.reglages.nouveauxParJour} nouveaux/jour atteinte`);
  return msgs.length ? h("a", { class: "petit lien-discret", href: "#/reglages" }, msgs.join(" · ") + " ›") : null;
}

// Rappel discret si aucune sauvegarde depuis 30 jours.
function rappelSauvegarde(reglages, nbEleves) {
  if (!nbEleves) return null;
  const depuis = reglages.derniereSauvegarde ? (Date.now() - reglages.derniereSauvegarde) / 86400000 : Infinity;
  if (depuis < 30) return null;
  return h("a", { class: "carte rappel", href: "#/reglages" },
    h("span", { class: "grand-emoji" }, "💾"),
    h("span", {}, h("strong", {}, reglages.derniereSauvegarde ? "Sauvegarde ancienne" : "Aucune sauvegarde"),
      h("br"), h("span", { class: "petit" }, "Enregistrez une sauvegarde dans « Sur mon iPhone »")),
    h("span", { class: "chevron" }, "›"));
}

export async function accueil() {
  const classes = trierClasses(await db.listeClasses());
  const eleves = await db.tousEleves();
  const parClasse = new Map(classes.map((c) => [c.id, []]));
  for (const e of eleves) parClasse.get(e.classeId)?.push(e);
  const jour = jourActuel();
  const quotas = await quotasDuJour(jour);
  const actives = classes.filter((c) => !c.archive);
  const archivees = classes.filter((c) => c.archive);
  const elevesActifs = actives.flatMap((c) => parClasse.get(c.id));
  const global = stats(elevesActifs, jour, quotas);

  if (!classes.length) {
    return {
      titre: "Trombino",
      actionHaut: h("a", { class: "btn-rond", href: "#/confidentialite", "aria-label": "Confidentialité" }, "🔒"),
      contenu: h("div", {},
        h("section", { class: "carte vide" },
          h("p", { class: "grand" }, "📷"),
          h("h2", {}, "Aucune classe"),
          h("p", {}, "Importez le trombinoscope PDF d'une classe (École Directe) pour commencer."),
          h("p", { class: "petit" }, "Pour essayer tout de suite, chargez une classe d'exemple fictive."),
          h("button", {
            type: "button", class: "btn",
            onclick: async (ev) => { ev.target.disabled = true; await chargerExemple(); toast("Classe d'exemple ajoutée"); aller("#/"); },
          }, "Charger la classe d'exemple"),
        ),
        h("section", { class: "carte vide" },
          h("p", {}, "Nouvel iPhone, ou app réinstallée ?"),
          boutonRestaurer("Restaurer une sauvegarde…", "btn")),
      ),
      barre: [boutonChoisirPdf("Importer des PDF")],
    };
  }

  const resume = h("section", { class: "carte resume" },
    h("div", { class: "chiffre" }, String(global.aReviser)),
    h("div", {},
      h("div", { class: "resume-titre" }, global.aReviser > 1 ? "cartes à réviser" : "carte à réviser"),
      h("div", { class: "petit" },
        `${global.dusAujourdhui} à revoir · ${global.nouveauxAujourdhui} ${global.nouveauxAujourdhui > 1 ? "nouveaux" : "nouveau"}`
        + (global.nouveaux > global.nouveauxAujourdhui ? ` (${global.nouveaux} en attente)` : "")),
      limiteAtteinte(global, quotas),
    ),
  );

  const liste = actives.length ? h("ul", { class: "liste" }, actives.map((c) => {
    const el = parClasse.get(c.id);
    const s = stats(el, jour, quotas);
    const apercu = el.slice(0, 3);
    return h("li", {},
      h("a", { class: "ligne", href: `#/classe/${c.id}` },
        h("div", { class: "pile" }, apercu.map((e) => photo(e.photo, "mini"))),
        h("div", { class: "ligne-texte" },
          h("div", { class: "ligne-titre" }, c.prioritaire ? `⭐ ${c.nom}` : c.nom),
          h("div", { class: "petit" }, [c.prof, pluriel(s.total, "élève")].filter(Boolean).join(" · ")),
        ),
        s.aReviser ? h("span", { class: "pastille" }, String(s.aReviser)) : h("span", { class: "coche" }, "✓"),
        h("span", { class: "chevron" }, "›"),
      ));
  })) : h("section", { class: "carte vide" }, h("p", {}, "Importez les trombinoscopes de cette année pour commencer à réviser."));

  // Années précédentes : repliées, plus révisées.
  const anciennes = archivees.length ? h("details", { class: "annees" },
    h("summary", { class: "section" }, `Années précédentes (${archivees.length})`),
    h("ul", { class: "liste" }, archivees.map((c) =>
      h("li", {}, h("a", { class: "ligne archivee", href: `#/classe/${c.id}` },
        h("div", { class: "ligne-texte" },
          h("div", { class: "ligne-titre" }, c.nom),
          h("div", { class: "petit" }, [c.archive, pluriel(parClasse.get(c.id).length, "élève")].join(" · "))),
        h("span", { class: "chevron" }, "›")))))) : null;

  return {
    titre: "Trombino",
    actionHaut: h("a", { class: "btn-rond", href: "#/confidentialite", "aria-label": "Confidentialité" }, "🔒"),
    contenu: h("div", {}, resume, h("h2", { class: "section" }, "Classes"), liste, anciennes,
      rappelSauvegarde(quotas.reglages, eleves.length),
      h("nav", { class: "liens-bas" },
        h("a", { href: "#/statistiques" }, "📊 Statistiques"),
        h("a", { href: "#/reglages" }, "⚙️ Réglages"),
        h("a", { href: "#/confidentialite" }, "🔒 Confidentialité")),
      h("p", { class: "petit centre" }, pluriel(eleves.length, "élève"))),
    barre: [
      boutonChoisirPdf("Importer", "btn"),
      h("button", { type: "button", class: "btn principal", disabled: !global.aReviser, onclick: () => aller("#/seance/tout") }, "Tout réviser"),
    ],
  };
}
