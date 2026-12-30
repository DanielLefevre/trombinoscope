// Tests de l'algorithme et du déroulement des séances : node tests/sm2.test.mjs
import { readFileSync } from "node:fs";
import { trierClasses, estAppris } from "../js/modele.js";
import { planifier, texteIntervalle } from "../js/sm2.js";
import { creerSeance, repondre, carteCourante, enRepassage, estFinie, instantane, restaurer } from "../js/seance.js";
import { nouvelEleve, stats } from "../js/modele.js";
import { calculerQuotas, borner } from "../js/reglages.js";

let echecs = 0;
const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };

// --- Mise à jour : sans changement de sw.js, l'iPhone ne voit pas la nouvelle version ---
const lire = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8");
const vApp = lire("js/version.js").match(/VERSION = "([^"]+)"/)[1];
const vSw = lire("sw.js").match(/const VERSION = "([^"]+)"/)?.[1];
ok(vApp === vSw, `même numéro dans sw.js et js/version.js → ${vSw} / ${vApp}`);

// --- Ordre des classes : Terminale en haut ---
const ordre = trierClasses(["6B", "CM2", "1ère A", "Term 2", "3e1", "2nde B", "6A", "TA", "4 C", "5D", "Atelier"].map((nom) => ({ nom }))).map((c) => c.nom);
ok(ordre.join() === "TA,Term 2,1ère A,2nde B,3e1,4 C,5D,6A,6B,CM2,Atelier", `ordre des classes → ${ordre.join(", ")}`);
ok(estAppris({ vu: true, rep: 1 }) && !estAppris({ vu: true, rep: 0 }) && !estAppris({ vu: false, rep: 0 }), "élève appris = dernière réponse réussie");

// --- SM-2 ---
let c = { rep: 0, ef: 2.5, ivl: 0 };
const suite = [];
for (let i = 0; i < 5; i++) { c = planifier(c, "bien"); suite.push(c.ivl); }
ok(suite.join(",") === "1,6,15,38,95", "« Bien » répété : 1, 6, 15, 38, 95 jours → " + suite);
ok(planifier({ rep: 0, ef: 2.5 }, "facile").ivl === 4 && planifier({ rep: 0, ef: 2.5 }, "difficile").ivl === 1, "carte nouvelle : Difficile 1 j, Bien 1 j, Facile 4 j");
const d = planifier({ rep: 3, ef: 2.5, ivl: 15 }, "difficile");
ok(d.ivl === 18 && Math.abs(d.ef - 2.36) < 1e-9, "Difficile : intervalle ×1,2 et facilité −0,14 → " + d.ivl + " j, ef " + d.ef.toFixed(2));
const f = planifier({ rep: 3, ef: 2.5, ivl: 15 }, "facile");
ok(f.ivl === 51 && Math.abs(f.ef - 2.6) < 1e-9, "Facile : plus long que Bien et facilité +0,1 → " + f.ivl + " j");
const r = planifier({ rep: 4, ef: 2.5, ivl: 40 }, "rate");
ok(r.rep === 0 && r.ivl === 1 && Math.abs(r.ef - 1.96) < 1e-9, "Raté : repart de zéro, facilité −0,54");
ok(planifier({ rep: 2, ef: 1.3, ivl: 10 }, "rate").ef === 1.3, "facilité jamais sous 1,3");
ok(planifier({ rep: 4, ef: 2.5, ivl: 40 }, "rate", { premiereReponse: false }).ef === 2.5, "repassage : facilité inchangée");
ok(planifier({ rep: 9, ef: 2.8, ivl: 300 }, "facile").ivl === 365, "intervalle plafonné à 1 an");
ok([1, 13, 14, 45, 90, 365].map(texteIntervalle).join("|") === "1 j|13 j|2 sem|6 sem|3 mois|1 an", "textes des intervalles");

// --- Séance ---
const jour = 20000;
const eleves = [];
for (let i = 0; i < 12; i++) eleves.push({ ...nouvelEleve({ classeId: "c", nom: "N" + i, prenom: "P" }) });
for (let i = 0; i < 3; i++) Object.assign(eleves[i], { vu: true, rep: 2, ivl: 6, due: jour });       // dus aujourd'hui
for (let i = 3; i < 5; i++) Object.assign(eleves[i], { vu: true, rep: 3, ivl: 20, due: jour + 5 });  // pas encore dus
const s = creerSeance(eleves, jour, { nouvelles: 5 });
ok(s.total === 8, "séance = 3 dus + 5 nouvelles (limite) = 8 cartes");
ok(![...s.cartes.keys()].some((id) => ["N3", "N4"].includes(s.cartes.get(id).nom)), "les cartes pas encore dues sont exclues");

// Classes prioritaires : leurs nouveaux passent d'abord, les autres complètent.
const groupes = [...Array(6)].map((_, i) => nouvelEleve({ classeId: i < 2 ? "p" : "a", nom: "G" + i }));
const sp = creerSeance(groupes, jour, { nouvelles: 3, prioritaires: new Set(["p"]) });
const classesTirees = [...sp.cartes.values()].map((e) => e.classeId).sort().join("");
ok(classesTirees === "app", "classe prioritaire : ses 2 nouveaux d'abord, puis 1 d'une autre → " + classesTirees);

// Rater la première carte : elle doit revenir après 3 à 5 autres cartes.
const premiere = carteCourante(s).id;
repondre(s, "rate");
const pos = s.file.indexOf(premiere);
ok(pos >= 3 && pos <= 5, "carte ratée replacée 3 à 5 cartes plus loin → " + pos);
let vues = 0, repassageVu = false, garde = 0;
while (!estFinie(s) && garde++ < 100) {
  if (carteCourante(s).id === premiere) { repassageVu = enRepassage(s); ok(vues >= 3 && vues <= 5, `revient après ${vues} cartes`); }
  repondre(s, carteCourante(s).id === premiere ? "difficile" : "bien");
  vues++;
}
ok(repassageVu, "🔄 signalé pendant le repassage");
ok(estFinie(s) && s.reussis.size === 8, "séance terminée quand les 8 cartes ont au moins « Difficile »");
const apres = s.cartes.get(premiere);
ok(apres.rep === 1 && apres.ivl === 1 && apres.due === jour + 1, "carte ratée puis réussie : revient demain");
ok(s.premieres.get(premiere) === "rate", "la première réponse est retenue pour le bilan");

// Ratée deux fois de suite, avec peu de cartes : jamais bloquée.
const s2 = creerSeance(eleves.slice(5, 7), jour);
repondre(s2, "rate"); repondre(s2, "rate"); repondre(s2, "bien"); repondre(s2, "bien");
ok(estFinie(s2), "petite séance avec deux ratés : se termine");

// Annuler la dernière réponse
const s3 = creerSeance(eleves.slice(5, 9), jour);
const avant = carteCourante(s3);
const copie = instantane(s3);
repondre(s3, "rate");
restaurer(s3, copie);
ok(carteCourante(s3).id === avant.id && !s3.rates.size && !s3.premieres.size && s3.file.length === 4, "↶ annuler : la séance revient exactement à l'état d'avant");
ok(s3.cartes.get(avant.id).rep === avant.rep, "↶ annuler : la progression de l'élève est rétablie");

// --- Limites quotidiennes ---
const enRetard = eleves.slice(0, 3).map((e, i) => ({ ...e, due: jour - i }));  // N0 dû aujourd'hui, N2 en retard de 2 j
const s4 = creerSeance([...enRetard, ...eleves.slice(5)], jour, { nouvelles: 2, revisions: 2 });
const noms4 = [...s4.cartes.values()].map((e) => e.nom);
ok(s4.total === 4, "limites 2 nouveaux + 2 révisions → 4 cartes");
ok(noms4.includes("N2") && noms4.includes("N1") && !noms4.includes("N0"), "les révisions les plus en retard passent d'abord");
ok(creerSeance(eleves, jour, { nouvelles: 0, revisions: 0 }).total === 0, "limites à 0 → rien à réviser");

const reg = { nouveauxParJour: 10, revisionsParJour: 100 };
const journal = [
  { eleveId: "a", premiere: true, nouveau: true, reponse: "rate" },
  { eleveId: "a", premiere: false, nouveau: true, reponse: "bien" },   // repassage : ne compte pas
  { eleveId: "b", premiere: true, nouveau: false, reponse: "bien" },
  { eleveId: "c", premiere: true, nouveau: false, reponse: "facile" },
];
const q = calculerQuotas(reg, journal);
ok(q.faits.nouveaux === 1 && q.faits.revisions === 2, "journal du jour : 1 nouveau, 2 révisions");
ok(q.nouveaux === 9 && q.revisions === 98, "places restantes : 9 nouveaux, 98 révisions");
ok(calculerQuotas({ nouveauxParJour: 0, revisionsParJour: 1 }, journal).revisions === 0, "jamais de quota négatif");
const st = stats(eleves, jour, { nouveaux: 2, revisions: 1 });
ok(st.dus === 3 && st.nouveaux === 7 && st.aReviser === 3, "stats : 1 révision + 2 nouveaux disponibles");
ok(borner("nouveauxParJour", "-4") === 0 && borner("revisionsParJour", "12,5abc") === 100 && borner("nouveauxParJour", "15") === 15, "réglages bornés");

console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon.");
process.exit(echecs ? 1 : 0);
