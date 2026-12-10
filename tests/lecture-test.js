// Page de test : lit les PDF choisis et affiche le résultat (utilisée par les tests automatiques).
import { lirePdf, terminerOcr } from "../js/import/lecture.js";
document.getElementById("f").addEventListener("change", async (ev) => {
  const resultats = [];
  const t0 = performance.now();
  try {
    for (const f of ev.target.files) {
      const r = await lirePdf(f, (m) => (document.title = m));
      resultats.push({ ...r, eleves: r.eleves.map((e) => ({ texte: e.texte, source: e.source, confiance: e.confiance, aVerifier: e.aVerifier, page: e.page, photo: e.photo ? e.photo.size : 0 })) });
      for (const e of r.eleves.slice(0, 6)) {
        const img = document.createElement("img"); img.src = URL.createObjectURL(e.photo); img.width = 90;
        document.getElementById("photos").append(img);
      }
    }
    await terminerOcr();
  } catch (e) { resultats.push({ erreur: String(e && e.stack || e) }); }
  document.getElementById("sortie").textContent = JSON.stringify({ duree: Math.round(performance.now() - t0), resultats }, null, 1);
  document.body.dataset.fini = "1";
});
