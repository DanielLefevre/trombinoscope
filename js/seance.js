// Déroulement d'une séance de révision (sans interface : testable à part).
//
// - Cartes de la séance : celles à revoir aujourd'hui (les plus en retard d'abord, dans la limite
//   de révisions du jour) + des nouvelles (dans la limite du jour), dans un ordre mélangé.
// - Les nouvelles viennent d'abord des classes marquées « à apprendre en premier ».
// - « Raté » : la carte revient 3 à 5 cartes plus loin (repassage 🔄).
// - Une carte quitte la séance dès qu'elle obtient au moins « Difficile ».
// - La séance se termine quand toutes les cartes l'ont quittée.

import { estDu } from "./modele.js";
import { planifier } from "./sm2.js";

export function melanger(liste, alea = Math.random) {
  const t = [...liste];
  for (let i = t.length - 1; i > 0; i--) {
    const j = Math.floor(alea() * (i + 1));
    [t[i], t[j]] = [t[j], t[i]];
  }
  return t;
}

export function creerSeance(eleves, jour, { nouvelles = Infinity, revisions = Infinity, prioritaires = new Set(), alea = Math.random } = {}) {
  const dus = melanger(eleves.filter((e) => estDu(e, jour)), alea)
    .sort((a, b) => a.due - b.due)
    .slice(0, revisions);
  const jamaisVus = melanger(eleves.filter((e) => !e.vu), alea);
  const nouveaux = [
    ...jamaisVus.filter((e) => prioritaires.has(e.classeId)),
    ...jamaisVus.filter((e) => !prioritaires.has(e.classeId)),
  ].slice(0, nouvelles);
  const cartes = melanger([...dus, ...nouveaux], alea);
  return {
    jour,
    file: cartes.map((e) => e.id),
    cartes: new Map(cartes.map((e) => [e.id, e])),
    total: cartes.length,
    reussis: new Set(),       // cartes sorties de la séance (au moins « Difficile »)
    rates: new Set(),         // cartes ratées au moins une fois pendant la séance
    premieres: new Map(),     // première réponse de chaque carte
    nouvelles: new Set(nouveaux.map((e) => e.id)),
    debut: Date.now(),
  };
}

export const carteCourante = (s) => s.cartes.get(s.file[0]) || null;
export const enRepassage = (s) => s.rates.has(s.file[0]);
export const estFinie = (s) => s.file.length === 0;

// Ce que donnerait chaque réponse pour la carte courante (pour afficher les intervalles sur les boutons).
export function apercuReponse(s, cle) {
  const e = carteCourante(s);
  return planifier(e, cle, { premiereReponse: !s.premieres.has(e.id) });
}

// Enregistre la réponse ; renvoie l'élève mis à jour (à sauvegarder).
export function repondre(s, cle, alea = Math.random) {
  const id = s.file.shift();
  const e = s.cartes.get(id);
  const premiere = !s.premieres.has(id);
  if (premiere) s.premieres.set(id, cle);
  const p = planifier(e, cle, { premiereReponse: premiere });
  const maj = { ...e, ...p, vu: true, due: s.jour + p.ivl, revuLe: Date.now() };
  s.cartes.set(id, maj);
  if (cle === "rate") {
    s.rates.add(id);
    const place = Math.min(s.file.length, 3 + Math.floor(alea() * 3)); // 3, 4 ou 5 cartes plus loin
    s.file.splice(place, 0, id);
  } else {
    s.reussis.add(id);
  }
  return maj;
}

// Annulation de la dernière réponse (bouton ↶) : on garde une copie de l'état avant chaque réponse.
export function instantane(s) {
  return {
    file: [...s.file], cartes: new Map(s.cartes), reussis: new Set(s.reussis),
    rates: new Set(s.rates), premieres: new Map(s.premieres),
  };
}
export function restaurer(s, copie) {
  Object.assign(s, copie);
}

// Retire un élève de la séance (supprimé pendant la révision).
export function retirerCarte(s, id) {
  s.file = s.file.filter((x) => x !== id);
  if (s.cartes.delete(id)) s.total--;
  s.reussis.delete(id); s.rates.delete(id); s.premieres.delete(id); s.nouvelles.delete(id);
}
