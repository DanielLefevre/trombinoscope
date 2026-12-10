// Répétition espacée SM-2 (algorithme de SuperMemo, base d'Anki), avec 4 réponses.
//
// - Facilité (ef) : commence à 2,5, minimum 1,3. Elle évolue selon la formule SM-2 à la
//   première réponse de chaque séance : Difficile la baisse, Bien la garde, Facile l'augmente.
// - Intervalle après une réussite : 1 jour, puis 6 jours, puis intervalle × facilité (SM-2 « Bien »).
//   « Difficile » allonge moins, « Facile » allonge plus (comme dans Anki).
// - « Raté » : la carte revient pendant la séance, puis le lendemain ; elle repart de zéro.

export const REPONSES = [
  { cle: "rate", emoji: "😰", texte: "Raté", q: 1 },
  { cle: "difficile", emoji: "😐", texte: "Difficile", q: 3 },
  { cle: "bien", emoji: "🙂", texte: "Bien", q: 4 },
  { cle: "facile", emoji: "😎", texte: "Facile", q: 5 },
];

const EF_MIN = 1.3;
const IVL_MAX = 365;

export function nouvelleFacilite(ef, q) {
  return Math.max(EF_MIN, ef + 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
}

// carte : { rep, ef, ivl } ; renvoie { rep, ef, ivl } après la réponse.
// premiereReponse : false pour un repassage dans la même séance (la facilité n'est alors pas modifiée).
export function planifier(carte, cle, { premiereReponse = true } = {}) {
  const { q } = REPONSES.find((r) => r.cle === cle);
  const rep = carte.rep || 0;
  const ivlAvant = carte.ivl || 0;
  const ef = premiereReponse ? nouvelleFacilite(carte.ef ?? 2.5, q) : (carte.ef ?? 2.5);

  if (q < 3) return { rep: 0, ef, ivl: 1 };

  let ivl;
  if (rep === 0) ivl = { 3: 1, 4: 1, 5: 4 }[q];
  else if (rep === 1) ivl = { 3: 4, 4: 6, 5: 8 }[q];
  else {
    const bien = Math.max(ivlAvant + 1, Math.round(ivlAvant * ef));
    if (q === 3) ivl = Math.max(ivlAvant + 1, Math.round(ivlAvant * 1.2));
    else if (q === 4) ivl = bien;
    else ivl = Math.max(bien + 1, Math.round(ivlAvant * ef * 1.3));
  }
  return { rep: rep + 1, ef, ivl: Math.min(ivl, IVL_MAX) };
}

// Texte court de l'intervalle pour les boutons : « 1 j », « 3 sem », « 2 mois », « 1 an ».
export function texteIntervalle(jours) {
  if (jours < 1) return "bientôt";
  if (jours < 14) return `${jours} j`;
  if (jours < 60) return `${Math.round(jours / 7)} sem`;
  if (jours < 365) return `${Math.round(jours / 30)} mois`;
  return `${Math.round(jours / 365)} an`;
}
