// Tente réellement de faire sortir des données, et vérifie que RIEN n'atteint le réseau.
// Lancé deux fois : avec un serveur qui ajoute le verrou aux réponses (cas strict),
// et avec un serveur simple comme GitHub Pages (seuls le verrou de la page et le service worker protègent).
// Usage : node tests/verrou.js http://localhost:PORT   (serveur : node tests/serveur.js PORT [--sans-verrou])
const { chromium, devices } = require("playwright");
const base = process.argv[2] || "http://localhost:8766";
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices["iPhone 13"] });
  const fuites = [];
  // Tout ce qui viserait un autre site est capté ici : si une requête arrive jusque-là, c'est une fuite.
  await ctx.route((url) => !url.href.startsWith(base), (route) => { fuites.push(route.request().method() + " " + route.request().url()); route.fulfill({ status: 200, body: "FUITE" }); });
  const p = await ctx.newPage();
  await p.goto(base + "/tests/verrou.html");
  await p.waitForSelector("body[data-fini]", { timeout: 30000 });
  const res = JSON.parse(await p.textContent("#sortie"));
  // Dernier essai : envoyer un formulaire vers un autre site (doit être refusé par le verrou).
  let violationFormulaire = false;
  await p.exposeFunction("signalerViolation", () => { violationFormulaire = true; });
  await p.evaluate(() => {
    document.addEventListener("securitypolicyviolation", (e) => { if (e.violatedDirective === "form-action") window.signalerViolation(); });
    document.getElementById("formulaire").submit();
  }).catch(() => {});
  await p.waitForTimeout(1500);
  res["page → formulaire"] = violationFormulaire ? "bloqué" : "non confirmé";
  // Ce que le serveur de l'app a réellement reçu (autre que de simples lectures).
  for (const r of await (await fetch(base + "/__recues")).json()) fuites.push("reçu par l'hébergeur : " + r);
  if (res["page → sendBeacon"] === "accepté par le navigateur") res["page → sendBeacon"] = "mis en attente par le navigateur, puis bloqué (rien reçu)";
  for (const [k, v] of Object.entries(res)) console.log(`   ${k} : ${v}`);
  const echec = fuites.length > 0 || res["service worker actif"] !== "oui";
  console.log(fuites.length ? "❌ FUITES : " + fuites.join(" | ") : "✅ aucune donnée n'a atteint le réseau");
  await b.close();
  process.exit(echec ? 1 : 0);
})();
