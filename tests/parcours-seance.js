// Test de bout en bout des séances de révision (navigateur au format iPhone 13).
// Prérequis : node tests/serveur.js 8766   — Lancement : node tests/parcours-seance.js [dossier-captures]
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
  p.on("console", (m) => { if (["error", "warning"].includes(m.type())) erreurs.push(m.text().slice(0, 200)); });
  ctx.on("request", (r) => { const u = r.url(); if (!/^(http:\/\/localhost:8766|blob:|data:)/.test(u)) sortantes.push(u); });
  const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };

  await p.goto(URL0); await p.waitForTimeout(1200);
  await p.click("text=Charger la classe d'exemple"); await p.waitForTimeout(1200);
  // Réglages : 10 nouveaux par jour par défaut → 5 avec le bouton « − ».
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(500);
  const champNouveaux = p.locator(".reglage").first().locator("input");
  ok((await champNouveaux.inputValue()) === "10", "réglages : 10 nouveaux par jour par défaut");
  for (let i = 0; i < 5; i++) { await p.locator(".reglage").first().locator("button", { hasText: "−" }).click(); await p.waitForTimeout(80); }
  ok((await champNouveaux.inputValue()) === "5", "bouton − : 5 nouveaux par jour");
  await p.screenshot({ path: S + "s5-reglages.png", fullPage: true });
  await p.goto(URL0 + "#/"); await p.waitForTimeout(500);
  await p.click("text=6e D (exemple)"); await p.waitForTimeout(500);
  await p.click(".barre-bas >> text=Réviser"); await p.waitForTimeout(600);

  ok((await p.textContent(".compteur")) === "✓ 0 / 8", "séance : 3 à revoir + 5 nouvelles (limite du jour) = 8 cartes");
  await p.screenshot({ path: S + "s3-question.png" });
  await p.click(".zone-photo"); await p.waitForTimeout(200);
  await p.screenshot({ path: S + "s3-reponse.png" });
  const intervalles = await p.$$eval(".reponse .intervalle", (l) => l.map((x) => x.textContent));
  console.log("   intervalles affichés :", intervalles.join(" | "));
  ok(intervalles[0] === "↻ bientôt", "« Raté » annonce un retour dans la séance");
  const nomRate = await p.textContent(".nom-prenom");
  await p.click(".reponse.rate"); await p.waitForTimeout(250);

  let vues = 0, repassage = false, captureRepassage = false;
  while (await p.$(".zone-photo")) {
    await p.click("text=Afficher le prénom"); await p.waitForTimeout(120);
    const nom = await p.textContent(".nom-prenom");
    if (nom === nomRate) {
      repassage = (await p.textContent(".compteur")).startsWith("🔄") && !!(await p.$("text=🔄 Repassage"));
      ok(vues >= 3 && vues <= 5, `la carte ratée revient après ${vues} cartes`);
      if (!captureRepassage) { await p.screenshot({ path: S + "s3-repassage.png" }); captureRepassage = true; }
      await p.click(".reponse.difficile");
    } else {
      await p.click(vues % 3 === 0 ? ".reponse.facile" : ".reponse.bien");
    }
    vues++;
    await p.waitForTimeout(200);
    if (vues > 30) break;
  }
  ok(repassage, "🔄 affiché pendant le repassage");
  ok(vues === 8, `8 cartes après le raté (7 autres + le repassage) → ${vues}`);
  ok(/#\/resultats/.test(p.url()), "écran Résultats à la fin");
  await p.waitForTimeout(300);
  await p.screenshot({ path: S + "s3-resultats.png", fullPage: true });
  const t = (await p.textContent("#app")).replace(/\s+/g, " ");
  ok(/8 élèves révisés/.test(t) && /88 %/.test(t), "bilan : 8 révisés, 88 % du premier coup");
  ok(/À retravailler/.test(t) && (await p.$$(".grille .tuile")).length === 1, "1 élève à retravailler");

  const etat = await p.evaluate(async () => {
    const db = await import("/js/db.js");
    const m = await import("/js/modele.js");
    const el = await db.tousEleves();
    const j = m.jourActuel();
    return { revus: el.filter((e) => e.revuLe).length, dusAujourdhui: el.filter((e) => m.estDu(e, j)).length, nouveaux: el.filter((e) => !e.vu).length };
  });
  ok(etat.revus === 8 && etat.dusAujourdhui === 0 && etat.nouveaux === 2, "progression enregistrée : 8 revus, plus rien de dû aujourd'hui, 2 nouveaux restants");

  // « Tout réviser » : classes mélangées.
  await p.goto(URL0 + "#/"); await p.waitForTimeout(500);
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-3A.pdf"]);
  await p.waitForURL(/#\/apercu/, { timeout: 60000 }); await p.waitForTimeout(300);
  await p.click(".barre-bas .principal");
  // v1.3 : sauvegarde proposée avant de modifier des données existantes.
  if (await p.waitForSelector("text=Enregistrer sans sauvegarde", { timeout: 1500 }).catch(() => null)) await p.click("text=Enregistrer sans sauvegarde");
  await p.waitForURL(/#\/$/); await p.waitForTimeout(500);
  ok((await p.textContent(".chiffre")) === "0", "accueil : 0 carte, la limite de 5 nouveaux est atteinte (toutes classes confondues)");
  ok(/limite de 5 nouveaux\/jour atteinte/.test(await p.textContent("#app")), "accueil : la limite atteinte est signalée");
  // Saisie directe : 10 nouveaux par jour → 5 de plus aujourd'hui.
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  await p.locator(".reglage").first().locator("input").fill("10");
  await p.locator(".reglage").first().locator("input").press("Enter"); await p.waitForTimeout(300);
  ok(/Aujourd'hui : 5 sur 10/.test(await p.textContent(".reglage")), "réglages : « Aujourd'hui : 5 sur 10 »");
  await p.goto(URL0 + "#/"); await p.waitForTimeout(500);
  ok((await p.textContent(".chiffre")) === "5", "accueil : 5 cartes après avoir relevé la limite");
  await p.click("text=Tout réviser"); await p.waitForTimeout(500);
  ok((await p.textContent(".compteur")) === "✓ 0 / 5", "Tout réviser : 5 cartes");
  const classesVues = new Set();
  for (let i = 0; i < 5; i++) {
    await p.click(".zone-photo"); await p.waitForTimeout(100);
    classesVues.add(await p.textContent(".nom-classe"));
    if (i === 0) await p.screenshot({ path: S + "s3-tout.png" });
    await p.click(".reponse.bien"); await p.waitForTimeout(150);
  }
  console.log("   classes rencontrées :", [...classesVues].join(", "));
  ok(classesVues.size >= 1 && [...classesVues].every((c) => ["3A", "6e D (exemple)"].includes(c)), "le nom de la classe est affiché avec l'élève");

  // Statistiques et historique
  await p.goto(URL0 + "#/statistiques"); await p.waitForTimeout(500);
  const ts = (await p.textContent("#app")).replace(/\s+/g, " ");
  ok(/13 élèves révisés/.test(ts), "statistiques : 13 élèves révisés aujourd'hui");
  ok(/1 jour ?d'affilée/.test(ts), "statistiques : série de 1 jour");
  ok((await p.$$(".graphe .graphe-barre")).length === 60, "graphiques : 30 derniers jours et 30 prochains");
  ok(/Rétention/.test(ts) && /Intervalles/.test(ts) && (await p.$$(".calendrier .jour")).length > 119, "rétention, intervalles et calendrier affichés");
  ok(/oublié 1 fois sur 1/.test(ts), "les plus oubliés : l'élève raté apparaît");
  await p.screenshot({ path: S + "s5-statistiques.png", fullPage: true });
  await p.click(".grille .tuile"); await p.waitForTimeout(400);
  const tf = (await p.textContent("#app")).replace(/\s+/g, " ");
  ok(/Historique/.test(tf) && /oublié 1 fois/.test(tf) && /Raté/.test(tf) && /Difficile 🔄/.test(tf), "fiche élève : historique (Raté puis Difficile en repassage)");
  await p.screenshot({ path: S + "s5-fiche.png", fullPage: true });

  // Quitter en cours de séance (limite relevée à 20)
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  await p.locator(".reglage").first().locator("input").fill("20");
  await p.locator(".reglage").first().locator("input").press("Enter"); await p.waitForTimeout(300);
  await p.goto(URL0 + "#/"); await p.waitForTimeout(400);
  await p.click("text=Tout réviser"); await p.waitForTimeout(400);
  await p.click(".zone-photo"); await p.click(".reponse.bien"); await p.waitForTimeout(200);
  await p.click("text=Terminer"); await p.waitForTimeout(300);
  await p.click(".feuille .btn.danger"); await p.waitForTimeout(500);
  ok(/Séance interrompue/.test(await p.textContent("#app")), "séance interrompue : bilan partiel");

  ok(!sortantes.length, "aucune requête hors du site " + (sortantes.length ? JSON.stringify(sortantes) : ""));
  ok(!erreurs.length, "aucune erreur " + (erreurs.length ? JSON.stringify(erreurs) : ""));
  await b.close();
  process.exit(echecs ? 1 : 0);
})();
