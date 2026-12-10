// Sauvegarde dans un fichier et restauration.
//
// Le fichier est créé dans l'iPhone puis confié à la fenêtre de partage d'iOS, où l'on choisit
// « Enregistrer dans Fichiers » → « Sur mon iPhone ». Rien n'est envoyé par l'app elle-même :
// c'est la seule fonction qui fait sortir des données de l'app, et uniquement à la demande.
// Avec un mot de passe, le contenu est chiffré (AES-GCM, clé dérivée par PBKDF2) : sans ce mot
// de passe, le fichier est illisible.
import * as db from "./db.js";

export const FORMAT = "trombino-sauvegarde";
export const FORMAT_CHIFFRE = "trombino-sauvegarde-chiffree";
const ITERATIONS = 600000;

// ————— Encodage —————
export function versBase64(donnees) {
  const o = donnees instanceof Uint8Array ? donnees : new Uint8Array(donnees);
  let s = "";
  for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode.apply(null, o.subarray(i, i + 0x8000));
  return btoa(s);
}
export function depuisBase64(texte) {
  const s = atob(texte);
  const o = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) o[i] = s.charCodeAt(i);
  return o;
}

// ————— Chiffrement —————
async function cle(motDePasse, sel, usages) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(motDePasse), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: sel, iterations: ITERATIONS },
    base, { name: "AES-GCM", length: 256 }, false, usages);
}

export async function chiffrer(texte, motDePasse) {
  const sel = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await cle(motDePasse, sel, ["encrypt"]);
  const donnees = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(texte));
  return JSON.stringify({
    format: FORMAT_CHIFFRE, version: 1, kdf: "PBKDF2-SHA256", iterations: ITERATIONS,
    sel: versBase64(sel), iv: versBase64(iv), donnees: versBase64(donnees),
  });
}

export async function dechiffrer(enveloppe, motDePasse) {
  const k = await cle(motDePasse, depuisBase64(enveloppe.sel), ["decrypt"]);
  try {
    const clair = await crypto.subtle.decrypt({ name: "AES-GCM", iv: depuisBase64(enveloppe.iv) }, k, depuisBase64(enveloppe.donnees));
    return new TextDecoder().decode(clair);
  } catch {
    throw new ErreurSauvegarde("Mot de passe incorrect.");
  }
}

export class ErreurSauvegarde extends Error {}

// ————— Création —————
const deuxChiffres = (n) => String(n).padStart(2, "0");
export function nomFichier(date = new Date()) {
  return `trombino-sauvegarde-${date.getFullYear()}-${deuxChiffres(date.getMonth() + 1)}-${deuxChiffres(date.getDate())}.json`;
}

// Prépare le fichier de sauvegarde (rien n'est enregistré ni envoyé ici).
export async function creerSauvegarde(motDePasse = "") {
  const { classes, eleves, revisions, reglages } = await db.exporterTout();
  const contenu = {
    format: FORMAT, version: 1, app: self.VERSION || "", creeLe: Date.now(),
    classes,
    eleves: eleves.map((e) => ({ ...e, photo: e.photo ? versBase64(e.photo) : null })),
    revisions,
    reglages: reglages.filter((r) => r.cle !== "derniereSauvegarde"),
  };
  let texte = JSON.stringify(contenu);
  if (motDePasse) texte = await chiffrer(texte, motDePasse);
  const fichier = new File([texte], nomFichier(), { type: "application/json" });
  return { fichier, classes: classes.length, eleves: eleves.length, chiffre: !!motDePasse };
}

// Confie le fichier à iOS (fenêtre de partage → « Enregistrer dans Fichiers »).
// À appeler directement depuis un toucher : iOS l'exige.
// Renvoie true si le fichier a été enregistré, false si l'utilisateur a annulé.
export async function partagerFichier(fichier) {
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
    } catch (e) {
      if (e?.name === "AbortError") return false;
      throw e;
    }
  } else {
    // Ordinateur ou navigateur sans partage : téléchargement local du fichier.
    const url = URL.createObjectURL(fichier);
    const a = document.createElement("a");
    a.href = url; a.download = fichier.name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  await db.ecrireReglage("derniereSauvegarde", Date.now());
  return true;
}

// ————— Restauration —————
// Lit le fichier choisi. Renvoie { chiffre: true, enveloppe } ou { chiffre: false, contenu }.
export async function lireFichier(fichier) {
  let objet;
  try {
    objet = JSON.parse(await fichier.text());
  } catch {
    throw new ErreurSauvegarde("Ce fichier n'est pas une sauvegarde Trombino.");
  }
  if (objet?.format === FORMAT_CHIFFRE) return { chiffre: true, enveloppe: objet };
  return { chiffre: false, contenu: verifier(objet) };
}

export async function ouvrirChiffre(enveloppe, motDePasse) {
  const texte = await dechiffrer(enveloppe, motDePasse);
  return verifier(JSON.parse(texte));
}

// Vérifie la sauvegarde et la remet dans la forme de la base (photos en ArrayBuffer).
export function verifier(c) {
  const ok = c && c.format === FORMAT && Array.isArray(c.classes) && Array.isArray(c.eleves);
  if (!ok) throw new ErreurSauvegarde("Ce fichier n'est pas une sauvegarde Trombino.");
  if (c.version > 1) throw new ErreurSauvegarde("Sauvegarde créée par une version plus récente : mettez l'app à jour.");
  const classes = c.classes.filter((x) => x && typeof x.id === "string");
  const ids = new Set(classes.map((x) => x.id));
  const eleves = c.eleves.filter((e) => e && typeof e.id === "string" && ids.has(e.classeId)).map((e) => {
    let photo = null;
    try { if (typeof e.photo === "string") photo = depuisBase64(e.photo).buffer; } catch { photo = null; }
    return { ...e, photo };
  });
  const idsEleves = new Set(eleves.map((e) => e.id));
  const revisions = (Array.isArray(c.revisions) ? c.revisions : []).filter((r) => r && idsEleves.has(r.eleveId));
  const reglages = (Array.isArray(c.reglages) ? c.reglages : []).filter((r) => r && typeof r.cle === "string" && r.cle !== "derniereSauvegarde");
  return { creeLe: c.creeLe, classes, eleves, revisions, reglages };
}

// Remplace toutes les données de l'app par celles de la sauvegarde.
export async function restaurer(contenu) {
  const reglages = [...contenu.reglages];
  if (contenu.creeLe) reglages.push({ cle: "derniereSauvegarde", valeur: contenu.creeLe });
  await db.remplacerTout({ ...contenu, reglages });
}
