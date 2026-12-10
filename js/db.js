// Stockage local (IndexedDB) : tout reste dans l'iPhone, dans l'espace de l'app.
// Tiroirs : « classes », « eleves » (photo et progression de chaque élève),
// « revisions » (journal : une ligne par réponse) et « reglages ».
//
// Les photos sont stockées comme de simples données (ArrayBuffer) et non comme des « Blob » :
// Safari peut invalider un Blob relu depuis la base dès que l'élève est réenregistré
// (photo remplacée par un « ? », puis échec de l'enregistrement suivant).
// Les mises à jour (progression, nom) ne réécrivent que les champs concernés, dans une seule opération.

const NOM_BD = "trombino";
const VERSION_BD = 2;
let bdPromesse = null;

function ouvrir() {
  if (!bdPromesse) {
    bdPromesse = new Promise((ok, ko) => {
      const r = indexedDB.open(NOM_BD, VERSION_BD);
      r.onupgradeneeded = () => {
        const bd = r.result;
        if (!bd.objectStoreNames.contains("classes")) bd.createObjectStore("classes", { keyPath: "id" });
        if (!bd.objectStoreNames.contains("eleves")) {
          bd.createObjectStore("eleves", { keyPath: "id" }).createIndex("classeId", "classeId");
        }
        // Version 2 : journal des révisions et réglages (les données existantes ne sont pas touchées).
        if (!bd.objectStoreNames.contains("revisions")) {
          const j = bd.createObjectStore("revisions", { keyPath: "id", autoIncrement: true });
          j.createIndex("eleveId", "eleveId");
          j.createIndex("classeId", "classeId");
          j.createIndex("jour", "jour");
        }
        if (!bd.objectStoreNames.contains("reglages")) bd.createObjectStore("reglages", { keyPath: "cle" });
      };
      r.onblocked = () => ko(new Error("Fermez les autres fenêtres de Trombino puis rouvrez l'app."));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    }).then(async (bd) => { await convertirAnciennesPhotos(bd); return bd; });
  }
  return bdPromesse;
}

const attendre = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

async function lire(tiroir, fn) {
  const bd = await ouvrir();
  return attendre(fn(bd.transaction(tiroir, "readonly").objectStore(tiroir)));
}

// Écriture groupée : tout réussit ou rien n'est enregistré.
async function ecrire(tiroirs, fn, bdDonnee) {
  const bd = bdDonnee || await ouvrir();
  return new Promise((ok, ko) => {
    const t = bd.transaction(tiroirs, "readwrite");
    fn(t);
    t.oncomplete = () => ok();
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error || new Error("Enregistrement annulé"));
  });
}

// ————— Photos —————
const estBlob = (x) => typeof Blob !== "undefined" && x instanceof Blob;

// Photo prête à être stockée (ArrayBuffer), quelle que soit sa forme d'origine.
async function photoStockable(photo) {
  if (!photo) return null;
  if (estBlob(photo)) return await photo.arrayBuffer();
  if (ArrayBuffer.isView(photo)) return photo.buffer.slice(photo.byteOffset, photo.byteOffset + photo.byteLength);
  return photo; // déjà un ArrayBuffer
}
async function prepare(e) {
  return "photo" in e ? { ...e, photo: await photoStockable(e.photo) } : e;
}

// Conversion unique des photos enregistrées par les versions précédentes (Blob → ArrayBuffer).
async function convertirAnciennesPhotos(bd) {
  const eleves = await attendre(bd.transaction("eleves", "readonly").objectStore("eleves").getAll());
  const aConvertir = eleves.filter((e) => estBlob(e.photo));
  if (!aConvertir.length) return;
  const convertis = [];
  for (const e of aConvertir) {
    try {
      convertis.push({ id: e.id, photo: await e.photo.arrayBuffer() });
    } catch (err) {
      console.warn("Photo illisible, à réimporter", e.id, err);
      convertis.push({ id: e.id, photo: null });
    }
  }
  await ecrire(["eleves"], (t) => {
    const s = t.objectStore("eleves");
    for (const c of convertis) {
      const r = s.get(c.id);
      r.onsuccess = () => { if (r.result) s.put({ ...r.result, photo: c.photo }); };
    }
  }, bd);
}

// ————— Lecture —————
export const listeClasses = () => lire("classes", (s) => s.getAll());
export const classe = (id) => lire("classes", (s) => s.get(id));
export const tousEleves = () => lire("eleves", (s) => s.getAll());
export const eleve = (id) => lire("eleves", (s) => s.get(id));
export const elevesDeClasse = (classeId) => lire("eleves", (s) => s.index("classeId").getAll(classeId));

// ————— Écriture —————
export const enregistrerClasse = (c) => ecrire(["classes"], (t) => t.objectStore("classes").put(c));

export async function enregistrerEleve(e) {
  const p = await prepare(e);
  return ecrire(["eleves"], (t) => t.objectStore("eleves").put(p));
}

// Modifie seulement certains champs d'un ou plusieurs élèves (relus dans la même opération).
// paires : [[id, { champ: valeur… }], …]
export const modifierEleves = (paires) =>
  ecrire(["eleves"], (t) => {
    const s = t.objectStore("eleves");
    for (const [id, champs] of paires) {
      const r = s.get(id);
      r.onsuccess = () => { if (r.result) s.put({ ...r.result, ...champs }); };
    }
  });
export const modifierEleve = (id, champs) => modifierEleves([[id, champs]]);

// Classe + élèves en une seule opération (utilisé par l'import).
// deplaces : élèves venus d'une autre classe ; leur historique suit (classeId mis à jour).
// classesVides : classes archivées devenues vides, supprimées dans la même opération.
export async function enregistrerClasseEtEleves(c, liste, { deplaces = [], classesVides = [] } = {}) {
  const prets = await Promise.all(liste.map(prepare));
  return ecrire(["classes", "eleves", "revisions"], (t) => {
    t.objectStore("classes").put(c);
    const s = t.objectStore("eleves");
    for (const e of prets) s.put(e);
    const journal = t.objectStore("revisions");
    for (const id of deplaces) {
      const r = journal.index("eleveId").openCursor(IDBKeyRange.only(id));
      r.onsuccess = () => { const k = r.result; if (k) { k.update({ ...k.value, classeId: c.id }); k.continue(); } };
    }
    for (const id of classesVides) t.objectStore("classes").delete(id);
  });
}

// Archive des classes (« Années précédentes ») : elles ne sont plus révisées ; rien n'est supprimé.
export const archiverClasses = (ids, annee) =>
  ecrire(["classes"], (t) => {
    const s = t.objectStore("classes");
    for (const id of ids) {
      const r = s.get(id);
      r.onsuccess = () => { if (r.result) s.put({ ...r.result, archive: annee || null }); };
    }
  });

// Élèves des classes de cette année (classes non archivées).
export async function elevesActifs() {
  const [classes, eleves] = await Promise.all([listeClasses(), tousEleves()]);
  const actives = new Set(classes.filter((c) => !c.archive).map((c) => c.id));
  return eleves.filter((e) => actives.has(e.classeId));
}

// Supprime aussi le journal des élèves concernés.
function supprimerJournal(t, index, valeurs) {
  const idx = t.objectStore("revisions").index(index);
  for (const v of valeurs) {
    const r = idx.openKeyCursor(IDBKeyRange.only(v));
    r.onsuccess = () => { const c = r.result; if (c) { t.objectStore("revisions").delete(c.primaryKey); c.continue(); } };
  }
}

export const supprimerEleves = (ids) =>
  ecrire(["eleves", "revisions"], (t) => {
    const s = t.objectStore("eleves");
    for (const id of ids) s.delete(id);
    supprimerJournal(t, "eleveId", ids);
  });
export const supprimerEleve = (id) => supprimerEleves([id]);

export const supprimerClasse = (id) =>
  ecrire(["classes", "eleves", "revisions"], (t) => {
    t.objectStore("classes").delete(id);
    const r = t.objectStore("eleves").index("classeId").openKeyCursor(IDBKeyRange.only(id));
    r.onsuccess = () => { const c = r.result; if (c) { t.objectStore("eleves").delete(c.primaryKey); c.continue(); } };
    supprimerJournal(t, "classeId", [id]);
  });

const TIROIRS = ["classes", "eleves", "revisions", "reglages"];
export const toutEffacer = () => ecrire(TIROIRS, (t) => { for (const n of TIROIRS) t.objectStore(n).clear(); });

// ————— Journal des révisions —————
export const revisionsDuJour = (jour) => lire("revisions", (s) => s.index("jour").getAll(jour));
export const revisionsDeLEleve = (id) => lire("revisions", (s) => s.index("eleveId").getAll(id));
export const toutesRevisions = () => lire("revisions", (s) => s.getAll());

// Une réponse en séance : progression de l'élève + ligne du journal, en une seule opération.
// Renvoie le numéro de la ligne du journal (pour pouvoir l'annuler).
export async function enregistrerReponse(eleveId, champs, revision) {
  const bd = await ouvrir();
  return new Promise((ok, ko) => {
    const t = bd.transaction(["eleves", "revisions"], "readwrite");
    let numero = null;
    const r = t.objectStore("eleves").get(eleveId);
    r.onsuccess = () => {
      if (!r.result) { t.abort(); return; }
      t.objectStore("eleves").put({ ...r.result, ...champs });
      t.objectStore("revisions").add(revision).onsuccess = (ev) => { numero = ev.target.result; };
    };
    t.oncomplete = () => ok(numero);
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error || new Error("Élève introuvable"));
  });
}

// « ↶ Annuler » : progression d'avant + suppression de la ligne du journal.
export const annulerReponse = (eleveId, champs, numero) =>
  ecrire(["eleves", "revisions"], (t) => {
    const r = t.objectStore("eleves").get(eleveId);
    r.onsuccess = () => { if (r.result) t.objectStore("eleves").put({ ...r.result, ...champs }); };
    if (numero != null) t.objectStore("revisions").delete(numero);
  });

// ————— Réglages —————
export const lireReglagesBruts = () => lire("reglages", (s) => s.getAll());
export const ecrireReglage = (cle, valeur) => ecrire(["reglages"], (t) => t.objectStore("reglages").put({ cle, valeur }));

// ————— Sauvegarde complète —————
export async function exporterTout() {
  const [classes, eleves, revisions, reglages] = await Promise.all([
    lire("classes", (s) => s.getAll()), lire("eleves", (s) => s.getAll()),
    lire("revisions", (s) => s.getAll()), lire("reglages", (s) => s.getAll()),
  ]);
  return { classes, eleves, revisions, reglages };
}

// Remplace TOUTES les données par celles d'une sauvegarde (une seule opération : tout ou rien).
export async function remplacerTout({ classes, eleves, revisions, reglages }) {
  const prets = await Promise.all(eleves.map(prepare));
  return ecrire(TIROIRS, (t) => {
    for (const n of TIROIRS) t.objectStore(n).clear();
    for (const c of classes) t.objectStore("classes").put(c);
    for (const e of prets) t.objectStore("eleves").put(e);
    for (const r of revisions) t.objectStore("revisions").put(r);
    for (const r of reglages) t.objectStore("reglages").put(r);
  });
}
