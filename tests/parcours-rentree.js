// Rentrée : archivage des classes, élèves retrouvés dans une autre classe, homonymes, sauvegarde avant import.
// Prérequis : node tests/serveur.js 8766   — Lancement : node tests/parcours-rentree.js [dossier-captures]
const { chromium, devices } = require("playwright");
const path = require("path");
const S = (process.argv[2] || ".") + "/";
const D = path.resolve(__dirname, "../demo") + "/";
const URL0 = "http://localhost:8766/";

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2, acceptDownloads: true });
  const p = await ctx.newPage();
  const erreurs = [];
  let echecs = 0;
  p.on("pageerror", (e) => erreurs.push("JS: " + e.message));
  const ok = (c, m) => { if (!c) echecs++; console.log((c ? "✅ " : "❌ ") + m); };
  const texte = async () => (await p.textContent("#app")).replace(/\s+/g, " ");
  const bd = (f, a) => p.evaluate(f, a);

  // « L'an dernier » : 3A importée, quelques élèves révisés.
  await p.goto(URL0); await p.waitForTimeout(1000);
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-3A.pdf"]);
  await p.waitForURL(/#\/apercu/, { timeout: 60000 }); await p.waitForTimeout(300);
  await p.click(".barre-bas .principal"); await p.waitForURL(/#\/$/); await p.waitForTimeout(400);
  const avant = await bd(async () => {
    const db = await import("/js/db.js"); const m = await import("/js/modele.js");
    const c = (await db.listeClasses())[0];
    const el = (await db.elevesDeClasse(c.id)).sort((a, b) => a.nom.localeCompare(b.nom));
    const j = m.jourActuel();
    // 3 élèves révisés (prochaine révision lointaine), avec une ligne de journal chacun.
    for (const e of el.slice(0, 3)) {
      await db.enregistrerReponse(e.id, { vu: true, rep: 4, ef: 2.6, ivl: 60, due: j + 40, revuLe: Date.now() - 1e9 },
        { eleveId: e.id, classeId: c.id, jour: j - 20, quand: Date.now() - 1e9, reponse: "bien", premiere: true, nouveau: false, ivlAvant: 20, ivlApres: 60 });
    }
    // Photos de « l'an dernier » différentes de celles du nouveau PDF.
    await db.modifierEleves(el.slice(0, 3).map((e) => [e.id, { photo: new Uint8Array([1, 2, 3]).buffer }]));
    // Un homonyme : copie d'un élève dans une autre classe (« 4D »).
    const copie = { ...el[5], id: "homonyme-4d", classeId: "c-4d" };
    await db.enregistrerClasseEtEleves({ id: "c-4d", nom: "4D", prof: "", creeLe: 1 }, [copie]);
    return { classeId: c.id, ids: el.slice(0, 3).map((e) => e.id), homonyme: m.nomAffiche(el[5]), n: el.length };
  });

  // Réglages → archiver les classes actuelles.
  await p.goto(URL0 + "#/reglages"); await p.waitForTimeout(400);
  await p.click("text=🎓 Archiver les classes actuelles…"); await p.waitForTimeout(300);
  ok(/Archiver 2 classes/.test(await p.textContent(".feuille")), "archivage : 2 classes proposées");
  ok((await p.inputValue(".feuille input")) === "2025-2026", "année proposée : 2025-2026");
  await p.click(".feuille .btn.principal"); await p.waitForTimeout(400);
  await p.goto(URL0 + "#/"); await p.waitForTimeout(400);
  let t = await texte();
  ok(/Années précédentes \(2\)/.test(t) && /Importez les trombinoscopes de cette année/.test(t), "accueil : 2 classes dans « Années précédentes », rien à réviser");
  ok(await p.isDisabled("text=Tout réviser"), "« Tout réviser » désactivé : les classes archivées ne sont plus révisées");
  await p.click("details.annees summary"); await p.waitForTimeout(200);
  await p.screenshot({ path: S + "r-accueil-archive.png" });

  // « Cette année » : la même 3A revient (les élèves sont retrouvés).
  await p.setInputFiles("input[type=file][accept*=pdf]", [D + "faux-trombi-3A.pdf"]);
  await p.waitForURL(/#\/apercu/, { timeout: 60000 }); await p.waitForTimeout(500);
  t = await texte();
  ok(!/Nouvelle année scolaire/.test(t), "pas d'avertissement de rentrée : les anciennes classes sont archivées");
  ok(new RegExp(`${avant.n - 1} élèves reconnus \\(dont ${avant.n - 1} d'une autre classe\\)`).test(t) && /1 homonyme à vérifier/.test(t),
    `aperçu : ${avant.n - 1} reconnus venus de « 3A (2025-2026) », 1 homonyme`);
  ok(/venait de 3A \(2025-2026\)/.test(t), "case : « venait de 3A (2025-2026) »");
  const tuileHomonyme = p.locator(".tuile-apercu.homonyme");
  ok((await tuileHomonyme.count()) === 1, "homonyme signalé en orange : " + avant.homonyme);
  const options = await tuileHomonyme.locator("select option").allTextContents();
  ok(options.length === 3 && options.some((o) => /3A \(2025-2026\)/.test(o)) && options.some((o) => /4D/.test(o)), "choix : nouvel élève, 3A (2025-2026) ou 4D");
  await tuileHomonyme.scrollIntoViewIfNeeded();
  await p.screenshot({ path: S + "r-apercu-homonyme.png" });
  await tuileHomonyme.locator("select").selectOption({ label: options.find((o) => /3A/.test(o)) }); await p.waitForTimeout(200);
  ok(/0|(?!1 homonyme à vérifier)/.test(await texte()) && !/homonyme à vérifier/.test(await texte()), "après choix : plus d'homonyme à vérifier");

  // Enregistrer : sauvegarde proposée d'abord.
  await p.click(".barre-bas .principal"); await p.waitForTimeout(300);
  ok(/Sauvegarder avant d'enregistrer/.test(await p.textContent(".feuille")), "sauvegarde proposée avant l'import");
  await p.click("text=Sauvegarder d'abord"); await p.waitForTimeout(300);
  await p.uncheck(".feuille .case input"); await p.click(".feuille >> text=Continuer");
  await p.waitForSelector("text=📤 Enregistrer le fichier");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click("text=📤 Enregistrer le fichier")]);
  ok(/trombino-sauvegarde/.test(dl.suggestedFilename()), "sauvegarde enregistrée : " + dl.suggestedFilename());
  await p.waitForURL(/#\/$/, { timeout: 10000 }); await p.waitForTimeout(500);

  const apres = await bd(async (av) => {
    const db = await import("/js/db.js"); const m = await import("/js/modele.js");
    const classes = await db.listeClasses();
    const nouvelle = classes.find((c) => !c.archive);
    const el = await db.elevesDeClasse(nouvelle.id);
    const j = m.jourActuel();
    const revus = el.filter((e) => av.ids.includes(e.id));
    const journal = (await db.toutesRevisions()).filter((r) => av.ids.includes(r.eleveId));
    return {
      classes: classes.map((c) => c.nom + (c.archive ? "/" + c.archive : "")).sort(),
      n: el.length, memesIds: revus.length,
      progression: revus.every((e) => e.ivl === 60 && e.rep === 4 && e.due === j && e.photoChangeeLe),
      journal: journal.length === 3 && journal.every((r) => r.classeId === nouvelle.id),
      homonyme4D: !!(await db.eleve("homonyme-4d")),
    };
  }, avant);
  ok(apres.classes.join(",") === "3A,4D/2025-2026", "classes : 3A (cette année), 4D archivée ; l'ancienne 3A vidée est supprimée → " + apres.classes);
  ok(apres.n === avant.n && apres.memesIds === 3, "les élèves gardent leur fiche (mêmes identifiants) dans la nouvelle 3A");
  ok(apres.progression, "progression gardée ; nouvelle photo → à revoir aujourd'hui");
  ok(apres.journal, "historique conservé et rattaché à la nouvelle classe");
  ok(apres.homonyme4D, "l'élève homonyme de 4D n'a pas été touché");
  t = await texte();
  ok(/Années précédentes \(1\)/.test(t) && /3A/.test(t), "accueil : 3A à réviser, 4D dans « Années précédentes »");

  await p.click("text=Tout réviser"); await p.waitForTimeout(400);
  ok(/📷 Nouvelle photo|Nouveau/.test(await texte()), "séance : étiquette « Nouveau » ou « 📷 Nouvelle photo »");
  let vuPhoto = false;
  for (let i = 0; i < 20 && (await p.$(".zone-photo")); i++) {
    if (await p.$("text=📷 Nouvelle photo")) { vuPhoto = true; await p.screenshot({ path: S + "r-nouvelle-photo.png" }); break; }
    await p.click(".zone-photo"); await p.click(".reponse.bien"); await p.waitForTimeout(150);
  }
  ok(vuPhoto, "un élève à la photo renouvelée revient avec « 📷 Nouvelle photo »");

  // Réactiver une classe archivée.
  await p.goto(URL0 + "#/"); await p.waitForTimeout(300);
  await p.click("details.annees summary"); await p.click("text=4D"); await p.waitForTimeout(300);
  ok(/Classe archivée \(2025-2026\)/.test(await texte()), "classe archivée : expliqué sur sa page");
  await p.click(".barre-bas >> text=Modifier"); await p.click("text=Réactiver la classe (à réviser)"); await p.waitForTimeout(300);
  await p.goto(URL0 + "#/"); await p.waitForTimeout(300);
  ok(!/Années précédentes/.test(await texte()), "4D réactivée : de retour dans les classes");

  ok(!erreurs.length, "aucune erreur " + (erreurs.length ? JSON.stringify(erreurs) : ""));
  await b.close();
  process.exit(echecs ? 1 : 0);
})();
