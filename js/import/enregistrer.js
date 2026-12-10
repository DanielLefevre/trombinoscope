// Enregistrement d'un import validé. Si la classe existe déjà, les élèves sont fusionnés :
// un élève reconnu (même nom) garde sa progression ; les nouveaux sont ajoutés ; personne n'est supprimé.
import * as db from "../db.js";
import { nouvelleClasse, nouvelEleve, separerNom, cleNom, cleClasse } from "../modele.js";

export async function classeExistante(nom) {
  const cle = cleClasse(nom);
  if (!cle) return null;
  return (await db.listeClasses()).find((c) => cleClasse(c.nom) === cle) || null;
}

export async function enregistrerImport(brouillons) {
  const bilan = { classes: 0, ajoutes: 0, reconnus: 0 };
  for (const b of brouillons) {
    const gardes = b.eleves.filter((e) => !e.retire && (e.texte.trim() || e.photo));
    if (!gardes.length || !b.classe.trim()) continue;
    const existante = await classeExistante(b.classe);
    const classe = existante
      ? { ...existante, nom: b.classe.trim(), prof: b.prof.trim() || existante.prof }
      : nouvelleClasse({ nom: b.classe.trim(), prof: b.prof.trim() });
    const anciens = existante ? await db.elevesDeClasse(existante.id) : [];
    const parCle = new Map(anciens.map((e) => [cleNom(e), e]));
    const aEcrire = [];
    for (const g of gardes) {
      const { nom, prenom } = separerNom(g.texte);
      const cle = cleNom({ nom, prenom });
      const ancien = cle ? parCle.get(cle) : null;
      if (ancien) {
        parCle.delete(cle);
        aEcrire.push({ ...ancien, nom, prenom, photo: g.photo || ancien.photo }); // progression conservée
        bilan.reconnus++;
      } else {
        aEcrire.push(nouvelEleve({ classeId: classe.id, nom, prenom, photo: g.photo }));
        bilan.ajoutes++;
      }
    }
    await db.enregistrerClasseEtEleves(classe, aEcrire);
    bilan.classes++;
  }
  return bilan;
}
