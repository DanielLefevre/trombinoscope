// Nouvelle année scolaire : les classes actuelles passent dans « Années précédentes ».
import * as db from "../db.js";
import { pluriel } from "../modele.js";
import { h, feuille, toast } from "../ui.js";

// Année scolaire qui vient de se terminer (rentrée en septembre) : « 2025-2026 » entre août 2026 et juillet 2027.
export function anneePrecedente(date = new Date()) {
  const y = date.getFullYear() - (date.getMonth() >= 7 ? 0 : 1);
  return `${y - 1}-${y}`;
}

// Renvoie true si des classes ont été archivées.
export async function archiverClassesActuelles() {
  const actives = (await db.listeClasses()).filter((c) => !c.archive);
  if (!actives.length) { toast("Aucune classe à archiver"); return false; }
  const champ = h("input", { class: "champ", type: "text", value: anneePrecedente(), autocomplete: "off", spellcheck: "false" });
  const ok = await feuille({
    titre: `Archiver ${pluriel(actives.length, "classe")} ?`,
    message: `${actives.map((c) => c.nom).join(", ")} passeront dans « Années précédentes » et ne seront plus révisées. ` +
      "Les élèves retrouvés dans les nouveaux trombinoscopes changeront de classe en gardant leur progression. Rien n'est supprimé.",
    contenu: h("div", { class: "formulaire" }, h("label", {}, h("span", {}, "Année scolaire"), champ)),
    actions: [{ texte: "Archiver", style: "principal" }],
  });
  if (!ok) return false;
  try {
    await db.archiverClasses(actives.map((c) => c.id), champ.value.trim() || anneePrecedente());
  } catch (e) {
    console.error(e);
    toast("L'archivage n'a pas pu être enregistré.");
    return false;
  }
  toast(pluriel(actives.length, "classe archivée", "classes archivées"));
  return true;
}
