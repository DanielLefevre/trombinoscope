// Tests des corrections de la version 1.1 (navigateur au format iPhone 13).
// Prérequis : node tests/serveur.js 8766   — Lancement : node tests/parcours-corrections.js [dossier-captures]
const { chromium, devices } = require("playwright");
const path = require("path");
const S = (process.argv[2] || ".") + "/";
const D = path.resolve(__dirname, "../demo") + "/";
const URL0 = "http://localhost:8766/";

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2 });
  // Espion : note chaque élève écrit dans la base (type de photo), et peut provoquer une panne d'écriture.
  await ctx.addInitScript(() => {
    window.__ecritures = [];
    window.__panne = 0;
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (v, ...r) {
      if (this.name === "eleves") {
        if (window.__panne > 0) { window.__panne--; throw new DOMException("panne simulée", "UnknownError"); }
        window.__ecritures.push(v.photo == null ? "aucune" : v.photo instanceof Blob ? "Blob" : v.photo instanceof ArrayBuffer ? "ArrayBuffer" : typeof v.photo);
      }
      return put.call(this, v, ...r);
    };
  });
  const p = await ctx.newPage();
  const erreurs = [];
  let echecs = 0;
  p.on("pageerror", (e) => { if (!/panne simulée/.test(e.message)) erreurs.push("JS: " + e.message); });
  const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };
  const photosChargees = () => p.$$eval("img.vignette, img.photo-seance", (l) => l.filter((i) => i.complete && i.naturalWidth > 0).length);

  // 1. Base au format des versions précédentes : photos enregistrées en « Blob ».
  await p.goto(URL0 + "manifest.webmanifest");
  await p.evaluate(async () => {
    const bd = await new Promise((ok) => {
      const r = indexedDB.open("trombino", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("classes", { keyPath: "id" }); r.result.createObjectStore("eleves", { keyPath: "id" }).createIndex("classeId", "classeId"); };
      r.onsuccess = () => ok(r.result);
    });
    const photo = async (teinte) => {
      const c = new OffscreenCanvas(60, 80); const g = c.getContext("2d");
      g.fillStyle = `hsl(${teinte},60%,60%)`; g.fillRect(0, 0, 60, 80); g.fillStyle = "#222"; g.fillRect(10 + teinte % 30, 20, 25, 30);
      return c.convertToBlob({ type: "image/jpeg" });
    };
    const eleves = [];
    for (let i = 0; i < 6; i++) eleves.push({ id: "e" + i, classeId: "c1", nom: "ANCIEN" + i, prenom: "Élève", photo: await photo(i * 50), vu: false, rep: 0, ef: 2.5, ivl: 0, due: null });
    await new Promise((ok) => {
      const t = bd.transaction(["classes", "eleves"], "readwrite");
      t.objectStore("classes").put({ id: "c1", nom: "Ancienne", prof: "M. TEST" });
      for (const e of eleves) t.objectStore("eleves").put(e);
      t.oncomplete = ok;
    });
    bd.close();
  });
  await p.goto(URL0); await p.waitForTimeout(1200);
  const types = await p.evaluate(async () => (await (await import("/js/db.js")).tousEleves()).map((e) => e.photo instanceof ArrayBuffer));
  ok(types.length === 6 && types.every(Boolean), "anciennes photos converties au nouveau format (6/6)");
  await p.click("text=Ancienne"); await p.waitForTimeout(500);
  ok((await photosChargees()) === 6, "les 6 photos converties s'affichent");

  // 2. Séance : un raté, le repassage doit montrer la photo ; aucune écriture ne doit toucher aux photos.
  await p.evaluate(() => { window.__ecritures.length = 0; });
  await p.click(".barre-bas >> text=Réviser"); await p.waitForTimeout(400);
  await p.click(".zone-photo"); await p.waitForTimeout(100);
  const rate = await p.textContent(".nom-famille");
  await p.click(".reponse.rate"); await p.waitForTimeout(200);
  let photoRepassage = null;
  for (let i = 0; i < 8 && (await p.$(".zone-photo")); i++) {
    if (await p.$("text=🔄 Repassage")) { await p.waitForTimeout(200); photoRepassage = (await photosChargees()) === 1; await p.screenshot({ path: S + "c-repassage.png" }); }
    await p.click(".zone-photo"); await p.waitForTimeout(80);
    await p.click(".reponse.bien"); await p.waitForTimeout(150);
  }
  ok(photoRepassage === true, `la photo de l'élève raté (${rate}) s'affiche au repassage`);
  const ecritures = await p.evaluate(() => window.__ecritures);
  ok(ecritures.length > 0 && ecritures.every((t) => t === "ArrayBuffer"), `séance : ${ecritures.length} écritures, photo toujours conservée au bon format (${[...new Set(ecritures)]})`);

  // 3. Panne d'écriture simulée : message honnête et sortie possible.
  await p.evaluate(async () => { const db = await import("/js/db.js"); const m = await import("/js/modele.js"); await db.modifierEleves((await db.tousEleves()).map((e) => [e.id, m.PROGRESSION_ZERO]));
    await db.ecrireReglage("nouveauxParJour", 11); }); // 6 nouveaux déjà vus aujourd'hui → 5 places
  await p.goto(URL0 + "#/"); await p.waitForTimeout(400);
  await p.click("text=Tout réviser"); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__panne = 1; });
  await p.click(".zone-photo"); await p.click(".reponse.bien"); await p.waitForTimeout(300);
  const message = await p.textContent(".toast").catch(() => "");
  ok(/n'a pas pu être enregistrée/.test(message) && !/[Ee]space/.test(message), "panne : message honnête → « " + message + " »");
  await p.screenshot({ path: S + "c-panne.png" });
  await p.click(".reponse.bien"); await p.waitForTimeout(300);
  ok((await p.textContent(".compteur")).startsWith("✓ 1"), "après la panne, la même réponse passe au second essai");
  await p.click(".btn-rond"); await p.waitForTimeout(300);
  await p.screenshot({ path: S + "c-menu.png" });
  await p.click(".feuille >> text=Supprimer"); await p.waitForTimeout(300);
  await p.click(".feuille .btn.danger"); await p.waitForTimeout(500);
  ok((await p.textContent(".compteur")).endsWith("/ 4"), "⋯ → supprimer un élève pendant la séance (5 → 4 cartes)");
  ok((await p.evaluate(async () => (await (await import("/js/db.js")).tousEleves()).length)) === 5, "l'élève est supprimé de la base");
  await p.click(".btn-rond"); await p.waitForTimeout(300);
  await p.click(".feuille >> text=Terminer la séance"); await p.waitForTimeout(500);
  ok(/#\/resultats/.test(p.url()), "⋯ → Terminer la séance, même au milieu d'une carte");

  // 4. Élèves sans photo : aperçu de l'import.
  await p.goto(URL0 + "#/"); await p.waitForTimeout(400);
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-3A.pdf"]);
  await p.waitForURL(/#\/apercu/, { timeout: 60000 }); await p.waitForTimeout(600);
  ok(await p.isVisible("text=Retirer les 4 élèves sans photo"), "aperçu : 4 élèves sans photo repérés (3 silhouettes + 1 case vide)");
  ok((await p.$$("text=Photo absente ?")).length === 4, "aperçu : étiquette « Photo absente ? » sur ces 4 élèves");
  await p.screenshot({ path: S + "c-apercu.png" });
  // On enregistre sans les retirer, pour tester la suppression depuis la classe.
  await p.click(".barre-bas .principal");
  // v1.3 : sauvegarde proposée avant de modifier des données existantes.
  if (await p.waitForSelector("text=Enregistrer sans sauvegarde", { timeout: 1500 }).catch(() => null)) await p.click("text=Enregistrer sans sauvegarde");
  await p.waitForURL(/#\/$/); await p.waitForTimeout(500);
  await p.click("text=3A"); await p.waitForTimeout(500);
  await p.click("text=Modifier"); await p.waitForTimeout(300);
  await p.click("text=Supprimer les élèves sans photo"); await p.waitForTimeout(800);
  ok(await p.isVisible("text=4 élèves sans photo"), "classe : les 4 élèves sans photo sont listés avant suppression");
  await p.screenshot({ path: S + "c-sansphoto.png" });
  await p.click(".feuille .btn.danger"); await p.waitForTimeout(600);
  ok(/23 élèves/.test(await p.textContent("#app")), "classe : 27 − 4 = 23 élèves");

  ok(!erreurs.length, "aucune erreur " + (erreurs.length ? JSON.stringify(erreurs) : ""));
  await b.close();
  process.exit(echecs ? 1 : 0);
})();
