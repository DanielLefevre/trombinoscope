// Règles communes : élèves, noms, dates, statistiques.

// Jour actuel (numéro de jour, heure locale). Les échéances de révision sont des numéros de jour.
export function jourActuel(date = new Date()) {
  return Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
}

export function nouvelEleve({ classeId, nom = "", prenom = "", photo = null }) {
  return {
    id: crypto.randomUUID(),
    classeId, nom, prenom, photo,
    // Progression (répétition espacée SM-2)
    vu: false,   // déjà révisé au moins une fois ?
    rep: 0,      // nombre de réussites d'affilée
    ef: 2.5,     // facilité
    ivl: 0,      // intervalle actuel, en jours
    due: null,   // jour de la prochaine révision
    creeLe: Date.now(),
  };
}

// Champs de progression d'un élève (les seuls modifiés pendant une séance).
export const progression = (e) => ({ vu: e.vu, rep: e.rep, ef: e.ef, ivl: e.ivl, due: e.due, revuLe: e.revuLe ?? null });
export const PROGRESSION_ZERO = { vu: false, rep: 0, ef: 2.5, ivl: 0, due: null, revuLe: null };

export function nouvelleClasse({ nom, prof = "" }) {
  return { id: crypto.randomUUID(), nom, prof, creeLe: Date.now() };
}

export const nomAffiche = (e) => [e.prenom, e.nom].filter(Boolean).join(" ") || "Sans nom";

const collation = new Intl.Collator("fr", { sensitivity: "base", numeric: true });
export const comparerTexte = (a, b) => collation.compare(a, b);
export const trierEleves = (liste) =>
  liste.sort((a, b) => comparerTexte(a.nom, b.nom) || comparerTexte(a.prenom, b.prenom));
// Niveau d'une classe d'après son nom, pour afficher les grands en haut. 0 = non reconnu (en bas).
const NIVEAUX = [
  [/^(bts|prepa|sup)/, 100],
  [/^(cm2)/, 25], [/^(cm1)/, 24], [/^(ce2)/, 23], [/^(ce1)/, 22], [/^(cp)/, 21],
  [/^(tps)/, 10], [/^(gs)/, 13], [/^(ms)/, 12], [/^(ps)/, 11],
  [/^(troisieme|3)/, 60], [/^(quatrieme|4)/, 50], [/^(cinquieme|5)/, 40], [/^(sixieme|6)/, 30],
  [/^(seconde|2)/, 70], [/^(premiere|1)/, 80],
  [/^t/, 90], // Terminale, Tle, Term, TA, TSTMG…
];
export const niveauClasse = (nom) => NIVEAUX.find(([motif]) => motif.test(cleClasse(nom)))?.[1] ?? 0;
export const trierClasses = (liste) =>
  liste.sort((a, b) => niveauClasse(b.nom) - niveauClasse(a.nom) || comparerTexte(a.nom, b.nom));
// « Appris » : déjà révisé, et la dernière réponse était réussie.
export const estAppris = (e) => e.vu && e.rep > 0;

// « DUPONT-MARTIN Marie Anne » → nom « DUPONT-MARTIN », prénom « Marie Anne ».
// Les mots tout en majuscules forment le nom de famille.
export function separerNom(texte) {
  const mots = texte.trim().split(/\s+/).filter(Boolean);
  const estMaj = (m) => /\p{L}/u.test(m) && m === m.toLocaleUpperCase("fr") && m.replace(/[^\p{L}]/gu, "").length > 1;
  const nom = mots.filter(estMaj);
  const prenom = mots.filter((m) => !estMaj(m));
  if (!nom.length || !prenom.length) return { nom: "", prenom: mots.join(" ") };
  return { nom: nom.join(" "), prenom: prenom.join(" ") };
}

// Clé de comparaison pour reconnaître un même élève : sans accents, sans majuscules,
// et quel que soit l'ordre des mots (« DUPONT Marie » = « Marie Dupont »).
const sansAccents = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const cleNom = (e) =>
  sansAccents(`${e.nom} ${e.prenom}`).replace(/[^a-z]+/g, " ").trim().split(" ").filter(Boolean).sort().join(" ");

// « 4A », « 4 A », « 4a » désignent la même classe.
export const cleClasse = (nom) => sansAccents(nom || "").replace(/[^a-z0-9]+/g, "");

export const estDu = (e, jour = jourActuel()) => e.vu && e.due != null && e.due <= jour;
export const estMaitrise = (e) => e.vu && e.ivl >= 21;

// quota : places restantes aujourd'hui { nouveaux, revisions } (voir reglages.js).
export function stats(eleves, jour = jourActuel(), quota = { nouveaux: Infinity, revisions: Infinity }) {
  let dus = 0, nouveaux = 0, maitrises = 0;
  for (const e of eleves) {
    if (!e.vu) nouveaux++;
    else if (estDu(e, jour)) dus++;
    if (estMaitrise(e)) maitrises++;
  }
  const dusAujourdhui = Math.min(dus, quota.revisions);
  const nouveauxAujourdhui = Math.min(nouveaux, quota.nouveaux);
  return { total: eleves.length, dus, nouveaux, maitrises, enCours: eleves.length - nouveaux - maitrises,
    dusAujourdhui, nouveauxAujourdhui, aReviser: dusAujourdhui + nouveauxAujourdhui };
}

export function decrireProgression(e, jour = jourActuel()) {
  if (!e.vu) return "Pas encore révisé";
  const ecart = e.due - jour;
  const quand = ecart <= 0 ? "à revoir aujourd'hui"
    : ecart === 1 ? "prochaine révision demain"
    : `prochaine révision dans ${ecart} jours`;
  return `${estMaitrise(e) ? "Maîtrisé" : "En cours d'apprentissage"} · ${quand}`;
}

export const pluriel = (n, un, plusieurs = un + "s") => `${n} ${n > 1 ? plusieurs : un}`;
