// Enregistrement d'un import validé.
//
// Les élèves sont reconnus par leur nom dans TOUTES les classes (y compris celles des années précédentes) :
// - un élève déjà dans la classe importée la garde, avec sa progression ;
// - un élève trouvé dans une autre classe (par exemple 5B l'an dernier → 4A) change de classe,
//   avec sa progression et son historique ;
// - deux élèves existants portent le même nom : rien n'est fusionné d'office, l'aperçu demande ;
// - les élèves absents du PDF sont conservés.
// Quand la photo change, l'élève garde sa progression mais revient dès aujourd'hui en révision.
import * as db from "../db.js";
import { nouvelleClasse, nouvelEleve, separerNom, cleNom, cleClasse, jourActuel } from "../modele.js";

// Classe de cette année portant ce nom (les classes archivées ne sont jamais complétées).
export async function classeExistante(nom, classes = null) {
  const cle = cleClasse(nom);
  if (!cle) return null;
  return (classes || await db.listeClasses()).find((c) => !c.archive && cleClasse(c.nom) === cle) || null;
}

// Ce qu'il faut savoir sur les élèves et classes déjà enregistrés (sans les photos).
export async function contexteImport() {
  const [classes, eleves] = await Promise.all([db.listeClasses(), db.tousEleves()]);
  return {
    classes,
    parId: new Map(classes.map((c) => [c.id, c])),
    eleves: eleves.map(({ photo, ...e }) => e),
  };
}

const cleTexte = (texte) => cleNom(separerNom(texte));

// Associe chaque case gardée à un élève existant ou non. Écrit dans chaque case e.lien :
// { type: "meme" | "deplace" | "nouveau" | "homonyme", eleve?, candidats }
// Une case peut porter un choix fait dans l'aperçu : e.choix = id d'un élève, ou "nouveau".
export function associer(brouillons, ctx) {
  const parCle = new Map();
  for (const e of ctx.eleves) {
    const k = cleNom(e);
    if (!k) continue;
    if (!parCle.has(k)) parCle.set(k, []);
    parCle.get(k).push(e);
  }
  const pris = new Set();
  const cases = [];
  for (const b of brouillons) {
    if (b.erreur) continue;
    const cible = ctx.classes.find((c) => !c.archive && cleClasse(c.nom) === cleClasse(b.classe) && cleClasse(b.classe)) || null;
    for (const e of b.eleves) {
      e.lien = null;
      if (e.retire) continue;
      const k = cleTexte(e.texte);
      cases.push({ e, cible, candidats: k ? parCle.get(k) || [] : [] });
    }
  }
  const lier = (c, eleve) => {
    pris.add(eleve.id);
    c.e.lien = { type: eleve.classeId === c.cible?.id ? "meme" : "deplace", eleve, candidats: c.candidats };
  };
  // 1. Choix faits dans l'aperçu.
  for (const c of cases) {
    if (!c.e.choix) continue;
    const choisi = c.candidats.find((x) => x.id === c.e.choix && !pris.has(x.id));
    if (choisi) lier(c, choisi);
    else c.e.lien = { type: c.candidats.length > 1 ? "homonyme" : "nouveau", candidats: c.candidats };
  }
  // 2. Le reste, automatiquement, seulement quand il n'y a aucun doute.
  for (const c of cases) {
    if (c.e.lien) continue;
    const libres = c.candidats.filter((x) => !pris.has(x.id));
    const memeClasse = libres.filter((x) => c.cible && x.classeId === c.cible.id);
    if (memeClasse.length === 1) lier(c, memeClasse[0]);
    else if (memeClasse.length === 0 && libres.length === 1) lier(c, libres[0]);
    else c.e.lien = { type: libres.length > 1 ? "homonyme" : "nouveau", candidats: c.candidats };
  }
  return cases.length;
}

// Résumé d'une classe de l'aperçu.
export function resumeClasse(b, ctx) {
  const r = { meme: 0, deplace: 0, nouveau: 0, homonyme: 0, absents: 0 };
  for (const e of b.eleves) if (e.lien) r[e.lien.type]++;
  const cible = ctx.classes.find((c) => !c.archive && cleClasse(c.nom) === cleClasse(b.classe) && cleClasse(b.classe));
  if (cible) {
    const presents = new Set(b.eleves.filter((e) => e.lien?.eleve).map((e) => e.lien.eleve.id));
    r.absents = ctx.eleves.filter((e) => e.classeId === cible.id && !presents.has(e.id)).length;
  }
  return r;
}

async function memesOctets(blob, ancienne) {
  if (!blob || !ancienne) return !blob && !ancienne;
  const a = new Uint8Array(await blob.arrayBuffer());
  const b = new Uint8Array(ancienne);
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export async function enregistrerImport(brouillons) {
  const bilan = { classes: 0, ajoutes: 0, reconnus: 0, deplaces: 0, nouvellesPhotos: 0 };
  const ctx = await contexteImport();
  associer(brouillons, ctx);
  const jour = jourActuel();
  const photos = new Map((await db.tousEleves()).map((e) => [e.id, e.photo]));

  for (const b of brouillons) {
    if (b.erreur) continue;
    const gardes = b.eleves.filter((e) => !e.retire && (e.texte.trim() || e.photo));
    if (!gardes.length || !b.classe.trim()) continue;
    const existante = await classeExistante(b.classe, ctx.classes);
    const classe = existante
      ? { ...existante, nom: b.classe.trim(), prof: b.prof.trim() || existante.prof }
      : nouvelleClasse({ nom: b.classe.trim(), prof: b.prof.trim() });
    if (!existante) ctx.classes.push(classe);
    const aEcrire = [], deplaces = [];
    const departs = new Map(); // classe d'origine → nombre d'élèves partis vers cette classe
    for (const g of gardes) {
      const { nom, prenom } = separerNom(g.texte);
      const ancien = g.lien?.eleve;
      if (!ancien) {
        aEcrire.push(nouvelEleve({ classeId: classe.id, nom, prenom, photo: g.photo }));
        bilan.ajoutes++;
        continue;
      }
      const maj = { ...ancien, classeId: classe.id, nom, prenom, photo: g.photo || photos.get(ancien.id) };
      // Nouvelle photo d'un élève déjà révisé : progression gardée, mais à revoir dès aujourd'hui.
      if (g.photo && !(await memesOctets(g.photo, photos.get(ancien.id)))) {
        maj.photoChangeeLe = Date.now();
        if (ancien.vu && (ancien.due == null || ancien.due > jour)) maj.due = jour;
        bilan.nouvellesPhotos++;
      }
      if (ancien.classeId !== classe.id) {
        deplaces.push(ancien.id);
        departs.set(ancien.classeId, (departs.get(ancien.classeId) || 0) + 1);
        bilan.deplaces++;
      }
      aEcrire.push(maj);
      bilan.reconnus++;
    }
    // (ctx.eleves reflète les classes avant ce PDF-ci.)
    // Classes archivées que tous les élèves ont quittées : supprimées (leurs élèves et leur historique ont suivi).
    const classesVides = [...departs.keys()].filter((id) => {
      const c = ctx.parId.get(id);
      return c?.archive && ctx.eleves.filter((e) => e.classeId === id).length === departs.get(id);
    });
    await db.enregistrerClasseEtEleves(classe, aEcrire, { deplaces, classesVides });
    // Mise à jour du contexte pour les classes suivantes de ce même import.
    const ecrits = new Map(aEcrire.map((e) => [e.id, e.classeId]));
    for (const e of ctx.eleves) if (ecrits.has(e.id)) e.classeId = ecrits.get(e.id);
    bilan.classes++;
  }
  return bilan;
}
