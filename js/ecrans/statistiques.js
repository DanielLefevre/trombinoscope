// Écran « Statistiques », inspiré de celles d'Anki : aujourd'hui, régularité (calendrier et 30 jours),
// prévisions, mémorisation, rétention, boutons de réponse, intervalles, classes, élèves les plus oubliés.
import * as db from "../db.js";
import { jourActuel, nomAffiche, pluriel, estMaitrise, estDu, estAppris, trierClasses } from "../modele.js";
import { h, photo } from "../ui.js";
import { REPONSES } from "../sm2.js";
import { rafraichir } from "../routeur.js";

let filtre = "tout"; // classe choisie (reste choisie tant que l'app est ouverte)

const SVG = "http://www.w3.org/2000/svg";
function s(tag, attrs = {}, ...enfants) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...enfants);
  return el;
}

// Date d'un numéro de jour (voir jourActuel).
const dateDuJour = (j) => new Date(j * 86400000 + 43200000); // midi (UTC) de ce jour : bonne date partout en France
const jourCourt = (j) => dateDuJour(j).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

// Calculs (sans interface : testables à part).
export function calculer(revisions, eleves, aujourdhui = jourActuel()) {
  const parJour = new Map(); // jour → élèves révisés ce jour-là (première réponse)
  const reponsesParJour = new Map();
  for (const r of revisions) {
    reponsesParJour.set(r.jour, (reponsesParJour.get(r.jour) || 0) + 1);
    if (r.premiere) parJour.set(r.jour, (parJour.get(r.jour) || 0) + 1);
  }
  const actifs = new Set(reponsesParJour.keys());

  // Série : jours d'affilée avec au moins une révision (aujourd'hui compte s'il y en a eu).
  let serie = 0;
  for (let j = actifs.has(aujourdhui) ? aujourdhui : aujourdhui - 1; actifs.has(j); j--) serie++;
  let record = 0, courant = 0, precedent = null;
  for (const j of [...actifs].sort((a, b) => a - b)) {
    courant = precedent === j - 1 ? courant + 1 : 1;
    record = Math.max(record, courant);
    precedent = j;
  }

  const jours30 = [];
  for (let j = aujourdhui - 29; j <= aujourdhui; j++) jours30.push({ jour: j, n: parJour.get(j) || 0 });
  const actifs30 = jours30.filter((d) => d.n > 0).length;

  const duJour = revisions.filter((r) => r.jour === aujourdhui);
  const premieresDuJour = duJour.filter((r) => r.premiere);
  const reussisDuJour = premieresDuJour.filter((r) => r.reponse !== "rate").length;

  const premieres = revisions.filter((r) => r.premiere);
  const ratesParEleve = new Map(), vusParEleve = new Map();
  for (const r of premieres) {
    vusParEleve.set(r.eleveId, (vusParEleve.get(r.eleveId) || 0) + 1);
    if (r.reponse === "rate") ratesParEleve.set(r.eleveId, (ratesParEleve.get(r.eleveId) || 0) + 1);
  }
  const parId = new Map(eleves.map((e) => [e.id, e]));
  const oublies = [...ratesParEleve.entries()]
    .filter(([id]) => parId.has(id))
    .map(([id, n]) => ({ eleve: parId.get(id), oublis: n, vus: vusParEleve.get(id) }))
    .sort((a, b) => b.oublis - a.oublis || a.vus - b.vus)
    .slice(0, 12);

  // Rétention : réussite à la première réponse du jour, élèves déjà connus et découvertes à part.
  const taux = (liste) => ({ total: liste.length,
    pct: liste.length ? Math.round((liste.filter((r) => r.reponse !== "rate").length / liste.length) * 100) : null });
  const retention = [["Aujourd'hui", 1], ["7 jours", 7], ["30 jours", 30], ["Depuis le début", Infinity]].map(([libelle, n]) => {
    const periode = premieres.filter((r) => r.jour > aujourdhui - n);
    return { libelle, connus: taux(periode.filter((r) => !r.nouveau)), nouveaux: taux(periode.filter((r) => r.nouveau)) };
  });

  const boutons = ["rate", "difficile", "bien", "facile"].map((cle) => ({ cle, n: revisions.filter((r) => r.reponse === cle).length }));

  const vus = eleves.filter((e) => e.vu);
  const intervalles = [["1 j", 1, 1], ["2 à 6 j", 2, 6], ["1 à 3 sem", 7, 20], ["3 sem à 2 mois", 21, 59], ["2 mois et +", 60, Infinity]]
    .map(([libelle, min, max]) => ({ libelle, n: vus.filter((e) => Math.max(1, e.ivl) >= min && Math.max(1, e.ivl) <= max).length }));

  // Prévisions : prochaine échéance de chaque élève déjà vu (les retards comptent pour aujourd'hui).
  const previsions = Array.from({ length: 30 }, (_, i) => ({ jour: aujourdhui + i, n: 0 }));
  for (const e of vus) {
    if (e.due == null) continue;
    const i = Math.max(0, e.due - aujourdhui);
    if (i < 30) previsions[i].n++;
  }

  // Projection : jour où tous les élèves auront été vus, au rythme des 14 derniers jours.
  // Il faut au moins une semaine d'historique pour que ce soit parlant.
  const premierVu = new Map();
  for (const r of premieres) if (!premierVu.has(r.eleveId) || r.jour < premierVu.get(r.eleveId)) premierVu.set(r.eleveId, r.jour);
  const debut = actifs.size ? Math.min(...actifs) : null;
  const fenetre = debut == null ? 0 : Math.min(14, aujourdhui - debut + 1);
  const decouverts = [...premierVu.entries()].filter(([id, j]) => parId.has(id) && j > aujourdhui - fenetre).length;
  const reste = eleves.length - vus.length;
  const projection = fenetre >= 7 && decouverts && reste
    ? { reste, parJour: decouverts / fenetre, jour: aujourdhui + Math.ceil((reste * fenetre) / decouverts) } : null;

  // Calendrier : 18 semaines, du lundi au dimanche (le jour 0, 1er janvier 1970, était un jeudi).
  const lundi = aujourdhui - ((aujourdhui + 3) % 7);
  const calendrier = [];
  for (let j = lundi - 17 * 7; j <= aujourdhui; j++) calendrier.push({ jour: j, n: parJour.get(j) || 0 });

  return {
    retention, boutons, intervalles, previsions, projection, calendrier,
    aujourdhui: {
      reponses: duJour.length,
      eleves: premieresDuJour.length,
      nouveaux: premieresDuJour.filter((r) => r.nouveau).length,
      taux: premieresDuJour.length ? Math.round((reussisDuJour / premieresDuJour.length) * 100) : null,
    },
    serie, record, actifs30, jours30,
    total: premieres.length,
    tauxGlobal: premieres.length ? Math.round((premieres.filter((r) => r.reponse !== "rate").length / premieres.length) * 100) : null,
    premierJour: actifs.size ? Math.min(...actifs) : null,
    memorisation: {
      nouveaux: eleves.filter((e) => !e.vu).length,
      enCours: eleves.filter((e) => e.vu && !estMaitrise(e)).length,
      maitrises: eleves.filter(estMaitrise).length,
    },
    demain: eleves.filter((e) => estDu(e, aujourdhui + 1)).length,
    semaine: eleves.filter((e) => estDu(e, aujourdhui + 7)).length,
    oublies,
  };
}

// Histogramme à une seule série (pas de légende). Toucher une barre affiche sa valeur.
function histogramme(donnees, { gauche, droite, decrire, resume, initial = donnees.length - 1, recentsDAbord = false }) {
  const L = 300, H = 120, haut = 16, bas = 18, pasX = L / donnees.length, largeur = pasX - 2;
  const max = Math.max(...donnees.map((d) => d.n), 1);
  const y = (n) => H - bas - (n / max) * (H - bas - haut);
  const legende = h("p", { class: "petit graphe-valeur", "aria-live": "polite" });
  const barres = [];
  const choisir = (i) => {
    legende.textContent = decrire(donnees[i]);
    barres.forEach((b, k) => b.classList.toggle("choisie", k === i));
  };
  const svg = s("svg", { viewBox: `0 0 ${L} ${H}`, class: "graphe", role: "img", "aria-label": `${resume}, maximum ${max}` });
  // Repère discret : ligne du maximum + ligne de base.
  svg.append(
    s("line", { x1: 0, x2: L, y1: y(max), y2: y(max), class: "graphe-grille" }),
    s("text", { x: L, y: y(max) - 4, "text-anchor": "end", class: "graphe-texte" }, String(max)),
    s("line", { x1: 0, x2: L, y1: H - bas, y2: H - bas, class: "graphe-axe" }),
    s("text", { x: 0, y: H - 4, class: "graphe-texte" }, gauche),
    s("text", { x: L, y: H - 4, "text-anchor": "end", class: "graphe-texte" }, droite));
  donnees.forEach((d, i) => {
    const x = i * pasX + 1, yb = H - bas;
    let barre;
    if (d.n) {
      const yt = y(d.n), r = Math.min(3, (yb - yt) / 2, largeur / 2);
      barre = s("path", { class: "graphe-barre", d:
        `M${x},${yb} V${yt + r} Q${x},${yt} ${x + r},${yt} H${x + largeur - r} Q${x + largeur},${yt} ${x + largeur},${yt + r} V${yb} Z` });
    } else {
      barre = s("rect", { class: "graphe-barre vide", x, y: yb - 2, width: largeur, height: 2, rx: 1 });
    }
    barres.push(barre);
    // Zone de toucher : toute la hauteur de la colonne.
    const zone = s("rect", { x: i * pasX, y: 0, width: pasX, height: H, class: "graphe-zone" });
    zone.addEventListener("click", () => choisir(i));
    svg.append(barre, zone);
  });
  choisir(initial);
  const tableau = h("details", { class: "petit" }, h("summary", {}, "Voir les chiffres"),
    h("table", { class: "tableau" }, h("tbody", {}, (recentsDAbord ? [...donnees].reverse() : donnees).filter((d) => d.n).map((d) =>
      h("tr", {}, h("td", {}, jourCourt(d.jour)), h("td", { class: "nombre" }, String(d.n)))))));
  return [svg, legende, tableau];
}

// Calendrier façon « carte de chaleur » : une colonne par semaine, plus foncé = plus d'élèves.
function calendrier(jours) {
  const max = Math.max(...jours.map((d) => d.n), 1);
  const legende = h("p", { class: "petit graphe-valeur", "aria-live": "polite" });
  let choisie = null;
  const cases = jours.map((d) => {
    const niveau = d.n ? Math.ceil((d.n / max) * 4) : 0;
    const texte = `${jourCourt(d.jour)} : ${d.n ? pluriel(d.n, "élève révisé", "élèves révisés") : "aucune révision"}`;
    const c = h("button", { type: "button", class: `jour n${niveau}`, "aria-label": texte });
    c.addEventListener("click", () => {
      choisie?.classList.remove("choisie");
      choisie = c;
      c.classList.add("choisie");
      legende.textContent = texte;
    });
    return c;
  });
  legende.textContent = "Touchez un jour pour voir le détail.";
  return [h("div", { class: "calendrier" }, cases), legende];
}

// La règle de sécurité de la page interdit l'attribut « style » : on passe par el.style.
const styler = (el, styles) => { Object.assign(el.style, styles); return el; };

// Ligne « libellé, barre, nombre ».
const ligneBarre = (libelle, n, max, classe = "") => h("li", {},
  h("span", { class: "rang-libelle" }, libelle),
  h("span", { class: "rang-piste" }, styler(h("span", { class: `rang-barre ${classe}` }), { width: `${max ? (n / max) * 100 : 0}%` })),
  h("span", { class: "rang-nombre" }, String(n)));

const tuile = (valeur, libelle) => h("div", { class: "stat" }, h("strong", {}, valeur), h("span", { class: "petit" }, libelle));

export async function ecranStatistiques() {
  const classes = trierClasses(await db.listeClasses());
  if (filtre !== "tout" && !classes.some((c) => c.id === filtre)) filtre = "tout";
  let [revisions, eleves] = await Promise.all([db.toutesRevisions(),
    filtre === "tout" ? db.elevesActifs() : db.elevesDeClasse(filtre)]);
  // Historique : celui des élèves concernés (il suit l'élève quand il change de classe).
  if (filtre !== "tout") {
    const ids = new Set(eleves.map((e) => e.id));
    revisions = revisions.filter((r) => ids.has(r.eleveId));
  }
  const st = calculer(revisions, eleves);
  const parClasse = classes.filter((c) => (filtre === "tout" ? !c.archive : c.id === filtre)).map((c) => {
    const el = eleves.filter((e) => e.classeId === c.id);
    const appris = el.filter(estAppris).length;
    return { nom: c.nom, total: el.length, appris, taux: el.length ? Math.round((appris / el.length) * 100) : 0 };
  });

  const choix = h("select", { class: "champ", "aria-label": "Classe" },
    h("option", { value: "tout" }, "Toutes les classes de cette année"),
    classes.filter((c) => !c.archive).map((c) => h("option", { value: c.id }, c.nom)),
    classes.filter((c) => c.archive).map((c) => h("option", { value: c.id }, `${c.nom} (${c.archive})`)));
  choix.value = filtre;
  choix.addEventListener("change", () => { filtre = choix.value; rafraichir(); });

  const a = st.aujourdhui;
  const m = st.memorisation;
  const totalM = m.nouveaux + m.enCours + m.maitrises;

  return {
    titre: "Statistiques",
    contenu: h("div", {},
      classes.length > 1 ? choix : null,

      h("h2", { class: "section" }, "Aujourd'hui"),
      h("section", { class: "carte stats" },
        tuile(String(a.eleves), a.eleves > 1 ? "élèves révisés" : "élève révisé"),
        tuile(String(a.nouveaux), a.nouveaux > 1 ? "nouveaux" : "nouveau"),
        tuile(a.taux == null ? "—" : `${a.taux} %`, "du premier coup"),
        tuile(String(a.reponses), a.reponses > 1 ? "réponses" : "réponse")),

      h("h2", { class: "section" }, "Régularité"),
      h("section", { class: "carte" },
        h("div", { class: "stats" },
          tuile(`${st.serie} ${st.serie > 1 ? "jours" : "jour"}`, "d'affilée"),
          tuile(`${st.actifs30} / 30`, "jours actifs"),
          tuile(`${st.record} ${st.record > 1 ? "jours" : "jour"}`, "meilleure série")),
        h("h3", { class: "graphe-titre" }, "Calendrier, 18 dernières semaines"),
        calendrier(st.calendrier),
        h("h3", { class: "graphe-titre" }, "Élèves révisés par jour, 30 derniers jours"),
        histogramme(st.jours30, { gauche: "il y a 30 j", droite: "aujourd'hui", resume: "Élèves révisés par jour sur 30 jours", recentsDAbord: true,
          decrire: (d) => `${jourCourt(d.jour)} : ${d.n ? pluriel(d.n, "élève révisé", "élèves révisés") : "aucune révision"}` })),

      h("h2", { class: "section" }, "Prévisions"),
      h("section", { class: "carte" },
        h("h3", { class: "graphe-titre premier" }, "Élèves à revoir, 30 prochains jours"),
        histogramme(st.previsions, { gauche: "aujourd'hui", droite: "dans 30 j", initial: 0, resume: "Élèves à revoir sur 30 jours",
          decrire: (d) => `${jourCourt(d.jour)} : ${pluriel(d.n, "élève")} à revoir` }),
        h("p", { class: "petit" }, "D'après les échéances actuelles. Les nouveaux élèves et les révisions suivantes s'y ajouteront."),
        st.projection ? h("p", {}, `À ce rythme (${st.projection.parJour.toFixed(1).replace(".", ",")} nouveaux par jour), ` +
          `tu auras vu les ${pluriel(st.projection.reste, "élève restant", "élèves restants")} vers le ` +
          `${dateDuJour(st.projection.jour).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })}.`) : null),

      h("h2", { class: "section" }, "Mémorisation"),
      h("section", { class: "carte" },
        totalM ? h("div", { class: "etat-cartes", "aria-hidden": "true" },
          [["maitrise", m.maitrises], ["encours", m.enCours], ["jamais", m.nouveaux]].filter(([, n]) => n)
            .map(([classe, n]) => styler(h("span", { class: classe }), { flexGrow: n }))) : null,
        h("div", { class: "stats" },
          tuile(String(m.nouveaux), "jamais révisés"),
          tuile(String(m.enCours), "en cours"),
          tuile(String(m.maitrises), "maîtrisés")),
        totalM ? h("p", { class: "petit" }, `Maîtrisé = prochaine révision dans 3 semaines ou plus. ` +
          `${Math.round((m.maitrises / totalM) * 100)} % des ${pluriel(totalM, "élève")} maîtrisés.`) : null,
        h("p", { class: "petit" }, `À revoir demain : ${st.demain} · d'ici 7 jours : ${st.semaine}`),
        st.total ? h("p", { class: "petit" }, `Depuis le ${dateDuJour(st.premierJour).toLocaleDateString("fr-FR")} : ` +
          `${pluriel(st.total, "révision")}, ${st.tauxGlobal} % réussies du premier coup.`) : null),

      h("h2", { class: "section" }, "Rétention"),
      h("section", { class: "carte" },
        h("table", { class: "tableau retention" },
          h("thead", {}, h("tr", {}, h("th", {}, ""), h("th", {}, "Déjà vus"), h("th", {}, "Nouveaux"))),
          h("tbody", {}, st.retention.map((l) => h("tr", {}, h("td", {}, l.libelle),
            [l.connus, l.nouveaux].map((t) => h("td", { class: "nombre" }, t.pct == null ? "—" : `${t.pct} %`,
              h("span", { class: "petit" }, ` (${t.total})`))))))),
        h("p", { class: "petit" }, "Réussite à la première réponse du jour. Entre parenthèses : le nombre de réponses comptées. " +
          "La colonne « Déjà vus » dit ce que tu retiens.")),

      h("h2", { class: "section" }, "Boutons de réponse"),
      h("section", { class: "carte" },
        h("ul", { class: "rangs" }, st.boutons.map((b) => {
          const r = REPONSES.find((x) => x.cle === b.cle);
          return ligneBarre(`${r.emoji} ${r.texte}`, b.n, Math.max(...st.boutons.map((x) => x.n)), b.cle);
        }))),

      h("h2", { class: "section" }, "Intervalles"),
      h("section", { class: "carte" },
        h("p", { class: "petit" }, "Dans combien de temps les élèves déjà vus ont été programmés."),
        h("ul", { class: "rangs" }, st.intervalles.map((i) =>
          ligneBarre(i.libelle, i.n, Math.max(...st.intervalles.map((x) => x.n)))))),

      parClasse.length ? [
        h("h2", { class: "section" }, "Appris par classe"),
        h("section", { class: "carte" },
          h("ul", { class: "rangs taux" }, parClasse.map((c) =>
            h("li", {},
              h("span", { class: "rang-libelle" }, `${c.nom} (${c.appris}/${c.total})`),
              h("span", { class: "rang-piste" }, styler(h("span", { class: "rang-barre bien" }), { width: `${c.taux}%` })),
              h("span", { class: "rang-nombre" }, `${c.taux} %`)))),
          h("p", { class: "petit" }, "Appris : élève déjà révisé, dont la dernière réponse était réussie."))] : null,

      h("h2", { class: "section" }, "Les plus oubliés"),
      st.oublies.length
        ? h("ul", { class: "grille" }, st.oublies.map((o) =>
          h("li", {}, h("a", { class: "tuile", href: `#/eleve/${o.eleve.id}` },
            photo(o.eleve.photo, "vignette"),
            h("span", { class: "tuile-nom" }, nomAffiche(o.eleve)),
            h("span", { class: "petit" }, `oublié ${o.oublis} fois sur ${o.vus}`)))))
        : h("section", { class: "carte" }, h("p", { class: "petit" },
          st.total ? "Aucun oubli pour l'instant. Bravo !" : "Les statistiques apparaîtront après vos premières révisions.")),
    ),
    barre: [h("a", { class: "btn principal", href: "#/" }, "‹ Accueil")],
  };
}
