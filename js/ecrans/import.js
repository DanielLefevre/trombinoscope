// Écran « Import » : choix des PDF dans l'app Fichiers, puis lecture avec suivi de l'avancement.
import { h, toast } from "../ui.js";
import { aller } from "../routeur.js";
import { importEnCours } from "../import/etat.js";
import { pluriel } from "../modele.js";

// Bouton qui ouvre directement l'app Fichiers (un ou plusieurs PDF).
export function boutonChoisirPdf(texte, classe = "btn principal") {
  const entree = h("input", { type: "file", accept: ".pdf,application/pdf", multiple: true, hidden: true });
  entree.addEventListener("change", () => {
    const fichiers = [...entree.files].filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    entree.value = "";
    if (!fichiers.length) { toast("Choisissez un fichier PDF"); return; }
    importEnCours.fichiers = fichiers;
    importEnCours.brouillons = null;
    aller("#/import");
  });
  return h("label", { class: classe, role: "button" }, texte, entree);
}

let numeroLecture = 0;

export async function ecranImport() {
  const fichiers = importEnCours.fichiers;
  if (!fichiers.length) {
    return {
      titre: "Importer",
      contenu: h("section", { class: "carte" },
        h("p", {}, "Choisissez un ou plusieurs trombinoscopes PDF d'École Directe (un fichier par classe)."),
        h("p", { class: "petit" }, "Les fichiers sont lus dans l'iPhone : rien n'est envoyé. Vous pourrez vérifier et corriger avant d'enregistrer.")),
      barre: [h("a", { class: "btn", href: "#/" }, "‹ Classes"), boutonChoisirPdf("Choisir des PDF")],
    };
  }

  const message = h("p", { class: "avancement" }, "Préparation…");
  const barre = h("div", { class: "jauge" }, h("div"));
  const moi = ++numeroLecture;
  setTimeout(() => lire(fichiers, moi, message, barre.firstChild), 30);

  return {
    titre: "Lecture…",
    sousTitre: pluriel(fichiers.length, "fichier"),
    contenu: h("section", { class: "carte" }, message, barre,
      h("p", { class: "petit" }, "Les noms sont lus dans le texte du PDF, ou reconnus sur l'iPhone si le document est scanné.")),
    barre: [h("button", { type: "button", class: "btn", onclick: () => { numeroLecture++; importEnCours.fichiers = []; aller("#/"); } }, "Annuler")],
  };
}

async function lire(fichiers, moi, message, jauge) {
  const actif = () => moi === numeroLecture;
  const { lirePdf, terminerOcr } = await import("../import/lecture.js");
  const brouillons = [];
  try {
    for (let i = 0; i < fichiers.length && actif(); i++) {
      jauge.style.width = `${Math.round((i / fichiers.length) * 100)}%`;
      try {
        const r = await lirePdf(fichiers[i], (m) => { if (actif()) message.textContent = m; });
        brouillons.push({ ...r, eleves: r.eleves.map((e) => ({ ...e, retire: false })) });
      } catch (e) {
        console.error(e);
        brouillons.push({ fichier: fichiers[i].name, erreur: messageErreur(e), classe: "", prof: "", eleves: [] });
      }
    }
  } finally {
    await terminerOcr().catch(() => {});
  }
  if (!actif()) return;
  jauge.style.width = "100%";
  importEnCours.fichiers = [];
  importEnCours.brouillons = brouillons;
  aller("#/apercu");
}

function messageErreur(e) {
  const nom = e?.name || "";
  if (nom === "PasswordException") return "Ce PDF est protégé par un mot de passe.";
  if (nom === "InvalidPDFException") return "Ce fichier n'est pas un PDF valide.";
  return "Ce fichier n'a pas pu être lu.";
}
