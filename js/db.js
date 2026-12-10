// Stockage local (IndexedDB) : tout reste dans l'iPhone, dans l'espace de l'app.
// Deux tiroirs : « classes » et « eleves » (avec la photo et la progression de chaque élève).
//
// Les photos sont stockées comme de simples données (ArrayBuffer) et non comme des « Blob » :
// Safari peut invalider un Blob relu depuis la base dès que l'élève est réenregistré
// (photo remplacée par un « ? », puis échec de l'enregistrement suivant).
// Les mises à jour (progression, nom) ne réécrivent que les champs concernés, dans une seule opération.

const NOM_BD = "trombino";
const VERSION_BD = 1;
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
      };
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
export async function enregistrerClasseEtEleves(c, liste, aSupprimer = []) {
  const prets = await Promise.all(liste.map(prepare));
  return ecrire(["classes", "eleves"], (t) => {
    t.objectStore("classes").put(c);
    const s = t.objectStore("eleves");
    for (const e of prets) s.put(e);
    for (const id of aSupprimer) s.delete(id);
  });
}

export const supprimerEleve = (id) => ecrire(["eleves"], (t) => t.objectStore("eleves").delete(id));
export const supprimerEleves = (ids) =>
  ecrire(["eleves"], (t) => { const s = t.objectStore("eleves"); for (const id of ids) s.delete(id); });

export async function supprimerClasse(id) {
  const ids = (await elevesDeClasse(id)).map((e) => e.id);
  return ecrire(["classes", "eleves"], (t) => {
    t.objectStore("classes").delete(id);
    const s = t.objectStore("eleves");
    for (const i of ids) s.delete(i);
  });
}

export const toutEffacer = () =>
  ecrire(["classes", "eleves"], (t) => { t.objectStore("classes").clear(); t.objectStore("eleves").clear(); });
