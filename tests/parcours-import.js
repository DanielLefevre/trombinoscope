// Test de bout en bout de l'import (navigateur au format iPhone 13).
// Prérequis : node tests/serveur.js 8766   — Lancement : node tests/parcours-import.js [dossier-captures]
const { chromium, devices } = require("playwright");
const path = require("path");
const S = (process.argv[2] || ".") + "/";
const D = path.resolve(__dirname, "../demo") + "/";
const URL0 = "http://localhost:8766/";

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2 });
  const p = await ctx.newPage();
  const erreurs = [], sortantes = [];
  let echecs = 0;
  p.on("pageerror", (e) => erreurs.push("JS: " + e.message));
  p.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !m.text().includes("verification.invalid")) erreurs.push(m.text().slice(0, 200)); });
  ctx.on("request", (r) => { const u = r.url(); if (!/^(http:\/\/localhost:8766|blob:|data:)/.test(u)) sortantes.push(u); });
  const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };
  const texte = async () => (await p.textContent("#app")).replace(/\s+/g, " ");

  await p.goto(URL0); await p.waitForTimeout(1500);
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-4B.pdf", D + "faux-trombi-3A.pdf", D + "faux-trombi-5C-scanne.pdf"]);
  await p.waitForTimeout(400);
  await p.screenshot({ path: S + "s2-lecture.png" });
  await p.waitForURL(/#\/apercu/, { timeout: 120000 });
  await p.waitForTimeout(500);
  ok((await p.$$(".bloc-classe")).length === 3, "3 classes dans l'aperçu");
  ok((await p.$$(".tuile-apercu")).length === 94, "94 élèves dans l'aperçu");
  const classes = await p.$$eval(".bloc-classe label:first-of-type input", (l) => l.map((i) => i.value));
  ok(classes.join(",") === "4B,3A,5C", "classes lues : " + classes);
  await p.screenshot({ path: S + "s2-apercu.png" });

  const champs = await p.$$(".champ-nom");
  await champs[1].fill("QUINCAMPOIX Inès-Marie");
  await p.click(".tuile-apercu >> nth=2 >> .retirer");
  await p.waitForTimeout(200);
  ok((await p.textContent(".barre-bas .principal")) === "Enregistrer (93)", "compteur après retrait : " + (await p.textContent(".barre-bas .principal")));
  await p.screenshot({ path: S + "s2-apercu-modifie.png" });
  await p.click("text=Enregistrer (93)");
  await p.waitForURL(/#\/$/); await p.waitForTimeout(600);
  await p.screenshot({ path: S + "s2-accueil.png" });
  const t = await texte();
  ok(/3A.*27 élèves/.test(t) && /4B.*32 élèves/.test(t) && /5C.*34 élèves/.test(t), "accueil : 3A 27, 4B 32, 5C 34");
  ok(/Mme LAMBERTIN/.test(t) && /M\. CORBELLINI/.test(t) && /Mme VERNOUILLET/.test(t), "professeurs principaux");

  await p.click("text=4B"); await p.waitForTimeout(500);
  ok(await p.isVisible("text=Inès-Marie QUINCAMPOIX"), "nom corrigé, affiché « Prénom NOM »");
  ok(await p.isVisible("text=Marie-Clémentine DE LA ROCHEFOUCAULD-VILLENEUVE"), "nom sur 2 lignes bien séparé");
  await p.screenshot({ path: S + "s2-classe.png" });

  // Progression simulée sur 2 élèves de 4B, puis réimport de 4B : fusion.
  await p.evaluate(async () => {
    const db = await import("/js/db.js");
    const c = (await db.listeClasses()).find((c) => c.nom === "4B");
    for (const e of (await db.elevesDeClasse(c.id)).filter((e) => ["DESNOUETTES", "TROUSSEVAL"].includes(e.nom))) {
      await db.enregistrerEleve({ ...e, vu: true, rep: 3, ivl: 15, ef: 2.6, due: 999999 });
    }
  });
  await p.goto(URL0 + "#/"); await p.waitForTimeout(500);
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-4B.pdf"]);
  await p.waitForURL(/#\/apercu/, { timeout: 60000 }); await p.waitForTimeout(500);
  ok(await p.isVisible("text=4B existe déjà"), "l'aperçu signale la classe existante");
  ok(await p.isVisible("text=🎓 Nouvelle année scolaire ?"), "l'aperçu propose d'archiver les classes (rentrée)");
  ok(/31 élèves reconnus · 2 nouveaux/.test(await p.textContent("#app")), "aperçu : 31 reconnus, 2 nouveaux (nom corrigé + case retirée)");
  await p.screenshot({ path: S + "s2-fusion.png" });
  await p.click(".barre-bas .principal");
  // v1.3 : sauvegarde proposée avant de modifier des données existantes.
  if (await p.waitForSelector("text=Enregistrer sans sauvegarde", { timeout: 1500 }).catch(() => null)) await p.click("text=Enregistrer sans sauvegarde");
 
  await p.waitForURL(/#\/$/); await p.waitForTimeout(400);
  const fusion = await p.evaluate(async () => {
    const db = await import("/js/db.js");
    const c = (await db.listeClasses()).filter((c) => c.nom === "4B");
    const el = await db.elevesDeClasse(c[0].id);
    return { nbClasses4B: c.length, nb: el.length, gardes: el.filter((e) => e.ivl === 15).map((e) => e.nom) };
  });
  ok(fusion.nbClasses4B === 1, "pas de classe 4B en double");
  ok(fusion.nb === 34, `4B : 32 + 1 case retirée (revenue) + « Inès » (nom corrigé, donc nouveau) = 34 → ${fusion.nb}`);
  ok(fusion.gardes.length === 2, "progression conservée : " + fusion.gardes.join(", "));

  // Hors connexion : import d'un PDF scanné (OCR).
  await ctx.setOffline(true);
  await p.goto(URL0 + "#/"); await p.waitForTimeout(800);
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-5C-scanne.pdf"]);
  await p.waitForURL(/#\/apercu/, { timeout: 120000 }); await p.waitForTimeout(400);
  ok((await p.$$(".tuile-apercu")).length === 34, "import scanné (OCR) HORS CONNEXION : 34 élèves");
  await ctx.setOffline(false);

  ok(!sortantes.length, "aucune requête hors du site " + (sortantes.length ? JSON.stringify(sortantes) : ""));
  ok(!erreurs.length, "aucune erreur " + (erreurs.length ? JSON.stringify(erreurs) : ""));
  await b.close();
  process.exit(echecs ? 1 : 0);
})();
