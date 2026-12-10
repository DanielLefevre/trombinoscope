// Stockage local (IndexedDB) : tout reste dans l'iPhone, dans l'espace de l'app.
// Deux tiroirs : « classes » et « eleves » (avec la photo et la progression de chaque élève).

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
    });
  }
  return bdPromesse;
}

const attendre = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

async function lire(tiroir, fn) {
  const bd = await ouvrir();
  return attendre(fn(bd.transaction(tiroir, "readonly").objectStore(tiroir)));
}

// Écriture groupée : tout réussit ou rien n'est enregistré.
async function ecrire(tiroirs, fn) {
  const bd = await ouvrir();
  return new Promise((ok, ko) => {
    const t = bd.transaction(tiroirs, "readwrite");
    fn(t);
    t.oncomplete = () => ok();
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error || new Error("Enregistrement annulé"));
  });
}

export const listeClasses = () => lire("classes", (s) => s.getAll());
export const classe = (id) => lire("classes", (s) => s.get(id));
export const tousEleves = () => lire("eleves", (s) => s.getAll());
export const eleve = (id) => lire("eleves", (s) => s.get(id));
export const elevesDeClasse = (classeId) => lire("eleves", (s) => s.index("classeId").getAll(classeId));

export const enregistrerClasse = (c) => ecrire(["classes"], (t) => t.objectStore("classes").put(c));
export const enregistrerEleve = (e) => ecrire(["eleves"], (t) => t.objectStore("eleves").put(e));
export const enregistrerEleves = (liste) =>
  ecrire(["eleves"], (t) => { const s = t.objectStore("eleves"); for (const e of liste) s.put(e); });

// Classe + élèves en une seule opération (utilisé par l'import).
export const enregistrerClasseEtEleves = (c, liste, aSupprimer = []) =>
  ecrire(["classes", "eleves"], (t) => {
    t.objectStore("classes").put(c);
    const s = t.objectStore("eleves");
    for (const e of liste) s.put(e);
    for (const id of aSupprimer) s.delete(id);
  });

export const supprimerEleve = (id) => ecrire(["eleves"], (t) => t.objectStore("eleves").delete(id));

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
