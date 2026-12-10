// Réglages (enregistrés dans l'iPhone) et limites quotidiennes, comme dans Anki :
// les limites valent pour la journée, toutes classes confondues.
import * as db from "./db.js";
import { jourActuel } from "./modele.js";

export const DEFAUTS = { nouveauxParJour: 10, revisionsParJour: 100, derniereSauvegarde: null };
export const BORNES = { nouveauxParJour: [0, 500], revisionsParJour: [0, 9999] };

export async function lireReglages() {
  const r = { ...DEFAUTS };
  for (const { cle, valeur } of await db.lireReglagesBruts()) if (cle in DEFAUTS) r[cle] = valeur;
  return r;
}

export function borner(cle, v) {
  const [min, max] = BORNES[cle];
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : DEFAUTS[cle];
}

// Ce qui a déjà été fait aujourd'hui, d'après le journal :
// un élève compte une seule fois, à sa première réponse de la journée.
export function utiliseAujourdhui(revisions) {
  const nouveaux = new Set(), revus = new Set();
  for (const r of revisions) {
    if (!r.premiere) continue;
    (r.nouveau ? nouveaux : revus).add(r.eleveId);
  }
  return { nouveaux: nouveaux.size, revisions: revus.size };
}

export function calculerQuotas(reglages, revisionsDuJour) {
  const u = utiliseAujourdhui(revisionsDuJour);
  return {
    nouveaux: Math.max(0, reglages.nouveauxParJour - u.nouveaux),
    revisions: Math.max(0, reglages.revisionsParJour - u.revisions),
    faits: u,
    reglages,
  };
}

// Places restantes aujourd'hui : { nouveaux, revisions, faits, reglages }.
export async function quotasDuJour(jour = jourActuel()) {
  const [reglages, revs] = await Promise.all([lireReglages(), db.revisionsDuJour(jour)]);
  return calculerQuotas(reglages, revs);
}
