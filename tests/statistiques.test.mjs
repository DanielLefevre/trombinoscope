// Calculs des statistiques : node tests/statistiques.test.mjs
import { calculer } from "../js/ecrans/statistiques.js";

let echecs = 0;
const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };
const J = 20814; // dimanche 27 décembre 2026
const eleves = [
  { id: "a", vu: true, ivl: 1, due: J - 2 }, { id: "b", vu: true, ivl: 6, due: J + 3 },
  { id: "c", vu: true, ivl: 30, due: J + 40 }, { id: "d", vu: false, ivl: 0, due: null },
];
const rev = (eleveId, jour, reponse, nouveau, premiere = true) => ({ eleveId, jour, reponse, nouveau, premiere });
const st = calculer([
  rev("a", J - 9, "bien", true), rev("b", J - 9, "rate", true), rev("b", J - 9, "bien", true, false),
  rev("a", J, "rate", false), rev("b", J, "bien", false), rev("c", J, "facile", true),
], eleves, J);

const [auj, sem, , tout] = st.retention;
ok(auj.connus.pct === 50 && auj.connus.total === 2 && auj.nouveaux.pct === 100, "rétention du jour : 50 % sur les déjà vus");
ok(sem.nouveaux.total === 1 && tout.nouveaux.total === 3 && tout.nouveaux.pct === 67, "rétention par période");
ok(st.boutons.map((b) => b.n).join() === "2,0,3,1", "boutons : toutes les réponses, repassages compris");
ok(st.intervalles.map((i) => i.n).join() === "1,1,0,1,0", "intervalles des élèves déjà vus");
ok(st.previsions[0].n === 1 && st.previsions[3].n === 1 && st.previsions.reduce((s, d) => s + d.n, 0) === 2, "prévisions : retard compté aujourd'hui, au-delà de 30 j exclu");
ok(st.projection && st.projection.reste === 1 && st.projection.jour === J + Math.ceil(10 / 3), "projection au rythme observé");
ok(calculer([rev("a", J, "bien", true)], eleves, J).projection === null, "pas de projection avec moins d'une semaine d'historique");
ok(st.calendrier.length === 126 && st.calendrier[0].jour === J - 125 && st.calendrier.at(-1).n === 3, "calendrier : 18 semaines à partir d'un lundi");
ok(calculer([], [], J).projection === null, "aucune donnée : rien ne casse");
console.log(echecs ? `\n${echecs} échec(s)` : "\nTout est bon.");
process.exit(echecs ? 1 : 0);
