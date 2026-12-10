// Tests de la version 1.2 : mise à niveau de la base, journal des révisions, sauvegarde et restauration.
// Prérequis : node tests/serveur.js 8766   — Lancement : node tests/parcours-sauvegarde.js [dossier-captures]
const { chromium, devices } = require("playwright");
const fs = require("fs");
const os = require("os");
const path = require("path");
const S = (process.argv[2] || ".") + "/";
const URL0 = "http://localhost:8766/";
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "trombino-"));

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2, acceptDownloads: true });
  const p = await ctx.newPage();
  const erreurs = [], sortantes = [];
  let echecs = 0;
  p.on("pageerror", (e) => erreurs.push("JS: " + e.message));
  ctx.on("request", (r) => { const u = r.url(); if (!/^(http:\/\/localhost:8766|blob:|data:)/.test(u)) sortantes.push(u); });
  const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };
  const bd = (code) => p.evaluate(code);
  const journal = () => bd(async () => (await (await import("/js/db.js")).toutesRevisions()).length);
  const texte = async () => (await p.textContent("#app")).replace(/\s+/g, " ");
  const toast = () => p.locator(".toast").last().textContent({ timeout: 2000 }).catch(() => "");

  // 1. Base de la version 1.1 (sans journal ni réglages) : elle doit être conservée telle quelle.
  await p.goto(URL0 + "manifest.webmanifest");
  await bd(async () => {
    const base = await new Promise((ok) => {
      const r = indexedDB.open("trombino", 1);
      r.onupgradeneeded = () => { r.result.createObjectStore("classes", { keyPath: "id" }); r.result.createObjectStore("eleves", { keyPath: "id" }).createIndex("classeId", "classeId"); };
      r.onsuccess = () => ok(r.result);
    });
    const photo = async (teinte) => {
      const c = new OffscreenCanvas(60, 80); const g = c.getContext("2d");
      g.fillStyle = `hsl(${teinte},60%,60%)`; g.fillRect(0, 0, 60, 80); g.fillStyle = "#222"; g.fillRect(10, 20 + teinte % 30, 25, 30);
      return (await c.convertToBlob({ type: "image/jpeg" })).arrayBuffer();
    };
    const jour = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60000) / 86400000);
    await new Promise(async (ok) => {
      const photos = [await photo(0), await photo(90), await photo(200)];
      const t = base.transaction(["classes", "eleves"], "readwrite");
      t.objectStore("classes").put({ id: "c1", nom: "5E", prof: "Mme FICTIVE" });
      t.objectStore("eleves").put({ id: "e0", classeId: "c1", nom: "ALPHA", prenom: "Anna", photo: photos[0], vu: true, rep: 3, ef: 2.3, ivl: 9, due: jour, revuLe: 1 });
      t.objectStore("eleves").put({ id: "e1", classeId: "c1", nom: "BRAVO", prenom: "Bruno", photo: photos[1], vu: false, rep: 0, ef: 2.5, ivl: 0, due: null });
      t.objectStore("eleves").put({ id: "e2", classeId: "c1", nom: "CHARLIE", prenom: "Chloé", photo: photos[2], vu: false, rep: 0, ef: 2.5, ivl: 0, due: null });
      t.oncomplete = ok;
    });
    base.close();
  });
  await p.goto(URL0); await p.waitForTimeout(1200);
  const apres = await bd(async () => {
    const db = await import("/js/db.js");
    const el = await db.tousEleves();
    const base = await new Promise((ok) => { const r = indexedDB.open("trombino"); r.onsuccess = () => ok(r.result); });
    const v = { version: base.version, tiroirs: [...base.objectStoreNames].sort().join(",") };
    return { ...v, n: el.length, anna: el.find((e) => e.id === "e0") };
  });
  ok(apres.version === 2 && apres.tiroirs === "classes,eleves,reglages,revisions", `base mise à niveau (v${apres.version} : ${apres.tiroirs})`);
  ok(apres.n === 3 && apres.anna.rep === 3 && apres.anna.ivl === 9 && apres.anna.ef === 2.3, "élèves et progression conservés par la mise à niveau");

  // 2. Journal : chaque réponse est notée ; « ↶ » efface la ligne et rétablit la progression.
  await p.click("text=Tout réviser"); await p.waitForTimeout(400);
  ok((await p.textContent(".compteur")) === "✓ 0 / 3", "séance : 1 à revoir + 2 nouveaux");
  await p.click(".zone-photo"); await p.click(".reponse.bien"); await p.waitForTimeout(300);
  ok((await journal()) === 1, "1 réponse → 1 ligne dans le journal");
  await p.click(".btn.annuler"); await p.waitForTimeout(300);
  ok((await journal()) === 0, "↶ annuler → la ligne du journal est effacée");
  const annaApres = await bd(async () => (await (await import("/js/db.js")).eleve("e0")));
  ok(annaApres.ivl === 9 && annaApres.rep === 3, "↶ annuler → progression d'Anna rétablie");
  for (let i = 0; i < 3; i++) {
    await p.click(".zone-photo"); await p.waitForTimeout(80);
    await p.click(i === 0 ? ".reponse.rate" : ".reponse.bien"); await p.waitForTimeout(200);
  }
  while (await p.$(".zone-photo")) { await p.click(".zone-photo"); await p.click(".reponse.bien"); await p.waitForTimeout(200); }
  const lignes = await bd(async () => (await (await import("/js/db.js")).toutesRevisions()));
  ok(lignes.length === 4 && lignes.filter((r) => r.premiere).length === 3 && lignes.filter((r) => r.nouveau && r.premiere).length === 2,
    `journal : ${lignes.length} réponses (3 premières, dont 2 nouveaux) + 1 repassage`);
  ok(lignes.every((r) => r.classeId === "c1" && typeof r.quand === "number" && "ivlAvant" in r && "ivlApres" in r), "journal : champs complets");

  // 3. Sauvegarde sans mot de passe (dans Chromium : téléchargement ; sur iPhone : fenêtre de partage).
  const originales = await bd(async () => (await (await import("/js/db.js")).tousEleves()).map((e) => [e.id, [...new Uint8Array(e.photo)].join(",")]));
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  ok(/Dernière sauvegarde : Jamais/.test(await texte()), "réglages : « Dernière sauvegarde : Jamais »");
  await p.goto(URL0 + "#/"); await p.waitForTimeout(400);
  ok(!!(await p.$(".carte.rappel")), "accueil : rappel « Aucune sauvegarde »");
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  await p.uncheck(".case input");
  await p.click("text=Créer une sauvegarde"); await p.waitForSelector("text=📤 Enregistrer le fichier");
  ok(/Fichier prêt : 1 classe, 3 élèves/.test(await texte()), "fichier prêt : 1 classe, 3 élèves");
  await p.screenshot({ path: S + "s5-sauvegarde.png", fullPage: true });
  let [dl] = await Promise.all([p.waitForEvent("download"), p.click("text=📤 Enregistrer le fichier")]);
  const fichierClair = path.join(TMP, dl.suggestedFilename());
  await dl.saveAs(fichierClair); await p.waitForTimeout(300);
  ok(/^trombino-sauvegarde-\d{4}-\d\d-\d\d\.json$/.test(dl.suggestedFilename()), "nom du fichier : " + dl.suggestedFilename());
  const clair = JSON.parse(fs.readFileSync(fichierClair, "utf8"));
  ok(clair.format === "trombino-sauvegarde" && clair.classes.length === 1 && clair.eleves.length === 3 && clair.revisions.length === 4,
    "contenu : 1 classe, 3 élèves, 4 lignes de journal");
  ok(clair.eleves.every((e) => typeof e.photo === "string" && e.photo.length > 100), "contenu : les 3 photos sont incluses");
  ok(/aujourd'hui/.test(await texte()), "réglages : dernière sauvegarde « aujourd'hui »");
  await p.goto(URL0 + "#/"); await p.waitForTimeout(400);
  ok(!(await p.$(".carte.rappel")), "accueil : plus de rappel après la sauvegarde");

  // 4. Tout effacer (comme une icône supprimée), puis restaurer depuis l'accueil vide.
  await bd(async () => (await import("/js/db.js")).toutEffacer());
  await p.goto(URL0 + "#/x"); await p.goto(URL0 + "#/"); await p.waitForTimeout(500);
  ok(/Aucune classe/.test(await texte()), "après effacement : accueil vide");
  await p.screenshot({ path: S + "s5-accueil-vide.png" });
  await p.setInputFiles("label:has-text('Restaurer') input", fichierClair); await p.waitForTimeout(400);
  ok(/Restaurer cette sauvegarde/.test(await p.textContent(".feuille")), "restauration : demande de confirmation");
  await p.click(".feuille .btn.principal"); await p.waitForURL(/#\/$/); await p.waitForTimeout(600);
  const restaure = await bd(async () => {
    const db = await import("/js/db.js");
    const el = await db.tousEleves();
    return { classes: (await db.listeClasses()).length, revisions: (await db.toutesRevisions()).length,
      photos: el.map((e) => [e.id, [...new Uint8Array(e.photo)].join(","), e.photo instanceof ArrayBuffer]), anna: el.find((e) => e.id === "e0") };
  });
  ok(restaure.classes === 1 && restaure.revisions === 4, "restauré : la classe et le journal");
  ok(restaure.photos.length === 3 && restaure.photos.every(([id, octets, ab]) => ab && octets === new Map(originales).get(id)), "restauré : les 3 photos, octet pour octet");
  ok(restaure.anna.ivl === clair.eleves.find((e) => e.id === "e0").ivl, "restauré : la progression");
  ok(/5E/.test(await texte()) && (await p.$$eval(".pile img", (l) => l.filter((i) => i.complete && i.naturalWidth > 0).length)) === 3, "accueil : la classe et ses photos s'affichent");

  // 5. Sauvegarde protégée par mot de passe.
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  ok(await p.isChecked(".case input"), "mot de passe proposé par défaut");
  await p.click("text=Créer une sauvegarde"); await p.waitForTimeout(300);
  const mdp = p.locator(".feuille input[type=password]");
  await mdp.nth(0).fill("secret123"); await mdp.nth(1).fill("autre");
  await p.click(".feuille .btn.principal"); await p.waitForTimeout(300);
  const t1 = await toast(); ok(/différents/.test(t1), "mots de passe différents : refusé → " + t1);
  await p.waitForTimeout(2000);
  await p.click("text=Créer une sauvegarde"); await p.waitForTimeout(300);
  await mdp.nth(0).fill("secret123"); await mdp.nth(1).fill("secret123");
  await p.click(".feuille .btn.principal");
  await p.waitForSelector("text=📤 Enregistrer le fichier", { timeout: 20000 });
  ok(/protégé par mot de passe/.test(await texte()), "fichier prêt, protégé par mot de passe");
  [dl] = await Promise.all([p.waitForEvent("download"), p.click("text=📤 Enregistrer le fichier")]);
  const fichierChiffre = path.join(TMP, "chiffre.json");
  await dl.saveAs(fichierChiffre);
  const brut = fs.readFileSync(fichierChiffre, "utf8");
  const env = JSON.parse(brut);
  ok(env.format === "trombino-sauvegarde-chiffree" && env.iterations >= 100000 && env.sel && env.iv, "fichier chiffré (AES-GCM, PBKDF2 " + env.iterations + ")");
  ok(!/ALPHA|BRAVO|CHARLIE|FICTIVE/.test(brut) && !brut.includes(clair.eleves[0].photo.slice(0, 40)), "aucun nom ni photo lisible dans le fichier chiffré");

  // Restauration : mauvais mot de passe, puis le bon.
  await bd(async () => (await import("/js/db.js")).toutEffacer());
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  await p.setInputFiles("label:has-text('Restaurer') input", fichierChiffre); await p.waitForTimeout(400);
  await p.fill(".feuille input[type=password]", "mauvais"); await p.click(".feuille .btn.principal"); await p.waitForTimeout(1500);
  ok(/Mot de passe incorrect/.test(await toast()), "mauvais mot de passe : « Mot de passe incorrect »");
  await p.waitForSelector(".feuille input[type=password]");
  await p.fill(".feuille input[type=password]", "secret123"); await p.click(".feuille .btn.principal"); await p.waitForTimeout(1500);
  await p.click(".feuille .btn.principal"); await p.waitForURL(/#\/$/); await p.waitForTimeout(500);
  const n = await bd(async () => { const db = await import("/js/db.js"); return [(await db.tousEleves()).length, (await db.toutesRevisions()).length]; });
  ok(n[0] === 3 && n[1] === 4, "bon mot de passe : 3 élèves et le journal restaurés");

  // 6. Fichier qui n'est pas une sauvegarde : rien n'est modifié.
  const faux = path.join(TMP, "autre.json");
  fs.writeFileSync(faux, JSON.stringify({ bonjour: 1 }));
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  await p.setInputFiles("label:has-text('Restaurer') input", faux); await p.waitForTimeout(400);
  const t2 = await toast(); ok(/pas une sauvegarde/.test(t2), "fichier quelconque : refusé → " + t2);

  // 7. Supprimer la classe efface aussi son journal.
  await bd(async () => (await import("/js/db.js")).supprimerClasse("c1"));
  ok((await journal()) === 0, "classe supprimée → journal effacé");

  ok(!sortantes.length, "aucune requête hors du site " + (sortantes.length ? JSON.stringify(sortantes) : ""));
  ok(!erreurs.length, "aucune erreur " + (erreurs.length ? JSON.stringify(erreurs) : ""));
  fs.rmSync(TMP, { recursive: true, force: true });
  await b.close();
  process.exit(echecs ? 1 : 0);
})();
