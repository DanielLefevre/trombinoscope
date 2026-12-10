// Écran « Aperçu » : vérifier et corriger avant d'enregistrer (classe, professeur, noms, cases à retirer).
import { h, photo, confirmer, toast } from "../ui.js";
import { aller } from "../routeur.js";
import { importEnCours } from "../import/etat.js";
import { classeExistante, enregistrerImport } from "../import/enregistrer.js";
import { pluriel, separerNom, nomAffiche } from "../modele.js";
import { boutonChoisirPdf } from "./import.js";
import { elevesSansPhoto } from "../photos.js";

export async function ecranApercu() {
  const brouillons = importEnCours.brouillons;
  if (!brouillons) { aller("#/"); return null; }
  const lisibles = brouillons.filter((b) => !b.erreur);

  const sections = await Promise.all(brouillons.map(sectionClasse));
  const total = () => lisibles.reduce((n, b) => n + b.eleves.filter((e) => !e.retire).length, 0);
  const bouton = h("button", { type: "button", class: "btn principal", onclick: enregistrer }, "");
  const majBouton = () => { const n = total(); bouton.textContent = `Enregistrer (${n})`; bouton.disabled = !n; };
  majBouton();
  document.addEventListener("apercu-change", majBouton);

  async function enregistrer() {
    const sansClasse = lisibles.find((b) => !b.classe.trim() && b.eleves.some((e) => !e.retire));
    if (sansClasse) { toast(`Indiquez le nom de la classe (${sansClasse.fichier})`); return; }
    bouton.disabled = true;
    let bilan;
    try {
      bilan = await enregistrerImport(lisibles);
    } catch (e) {
      console.error(e);
      bouton.disabled = false;
      toast(e?.name === "QuotaExceededError"
        ? "Espace insuffisant sur l'iPhone : libérez de la place puis réessayez."
        : "L'enregistrement a échoué. Réessayez.");
      return;
    }
    importEnCours.brouillons = null;
    document.removeEventListener("apercu-change", majBouton);
    const morceaux = [pluriel(bilan.classes, "classe enregistrée", "classes enregistrées")];
    if (bilan.ajoutes) morceaux.push(pluriel(bilan.ajoutes, "élève ajouté", "élèves ajoutés"));
    if (bilan.reconnus) morceaux.push(`${pluriel(bilan.reconnus, "élève reconnu", "élèves reconnus")} (progression gardée)`);
    toast(morceaux.join(" · "));
    aller("#/");
  }

  async function annuler() {
    if (await confirmer("Abandonner l'import ?", "Rien ne sera enregistré.", "Abandonner")) {
      importEnCours.brouillons = null;
      document.removeEventListener("apercu-change", majBouton);
      aller("#/");
    }
  }

  return {
    titre: "Aperçu",
    sousTitre: "Vérifiez avant d'enregistrer",
    contenu: h("div", {},
      h("p", { class: "petit infos" }, "Touchez un nom pour le corriger. ✕ retire une case (photo mal découpée, case en trop)."),
      sections,
      lisibles.length ? null : h("div", { class: "centre" }, boutonChoisirPdf("Choisir d'autres PDF", "btn large")),
    ),
    barre: [h("button", { type: "button", class: "btn", onclick: annuler }, "Annuler"), bouton],
  };
}

const signaler = () => document.dispatchEvent(new Event("apercu-change"));

async function sectionClasse(b) {
  if (b.erreur) {
    return h("section", { class: "carte erreur" }, h("h2", {}, "📄 " + b.fichier), h("p", {}, b.erreur));
  }
  const avis = h("p", { class: "avis" });
  const compte = h("p", { class: "petit" });

  async function majAvis() {
    const ex = await classeExistante(b.classe);
    avis.hidden = !ex;
    if (ex) avis.textContent = `${ex.nom} existe déjà : les élèves reconnus garderont leur progression, les nouveaux seront ajoutés.`;
  }
  function majCompte() {
    const gardes = b.eleves.filter((e) => !e.retire);
    const doutes = gardes.filter((e) => e.aVerifier).length;
    compte.textContent = pluriel(gardes.length, "élève") + (doutes ? ` · ${doutes} à vérifier (en orange)` : "") +
      (b.eleves.length > gardes.length ? ` · ${b.eleves.length - gardes.length} retiré(s)` : "");
    signaler();
  }

  const champClasse = h("input", { class: "champ" + (b.classeIncertaine ? " douteux" : ""), type: "text", value: b.classe, autocomplete: "off", spellcheck: "false" });
  champClasse.addEventListener("input", () => { b.classe = champClasse.value; champClasse.classList.remove("douteux"); });
  champClasse.addEventListener("change", majAvis);
  const champProf = h("input", { class: "champ", type: "text", value: b.prof, autocomplete: "off", spellcheck: "false", placeholder: "Mme Dupont" });
  champProf.addEventListener("input", () => { b.prof = champProf.value; });

  // Élèves sans vraie photo (case vide ou silhouette identique) : signalés, et retirables d'un coup.
  const sans = await elevesSansPhoto(b.eleves.map((e, i) => ({ id: i, photo: e.photo })));
  b.eleves.forEach((e, i) => { if (sans.has(i)) { e.sansPhoto = true; e.aVerifier = true; } });
  const tuiles = b.eleves.map((e) => tuileEleve(e, majCompte));
  const boutonSans = sans.size ? h("button", {
    type: "button", class: "btn large",
    onclick: () => { b.eleves.forEach((e) => { if (e.sansPhoto && !e.retire) e.basculer(true); }); boutonSans.disabled = true; },
  }, `Retirer les ${pluriel(sans.size, "élève")} sans photo`) : null;
  majCompte();
  await majAvis();

  return h("section", { class: "bloc-classe" },
    h("div", { class: "carte formulaire" },
      h("p", { class: "petit fichier" }, `📄 ${b.fichier} · ${pluriel(b.pages, "page")}`),
      h("label", {}, h("span", {}, "Classe"), champClasse),
      h("label", {}, h("span", {}, "Professeur principal"), champProf),
      avis, compte, boutonSans),
    b.eleves.length ? h("ul", { class: "grille-apercu" }, tuiles)
      : h("p", { class: "carte" }, "Aucun élève trouvé dans ce fichier. Vérifiez qu'il s'agit bien d'un trombinoscope École Directe."),
  );
}

function tuileEleve(e, majCompte) {
  const affichage = h("span", { class: "tuile-nom petit" });
  const champ = h("input", { class: "champ champ-nom", type: "text", value: e.texte, autocomplete: "off", spellcheck: "false", placeholder: "NOM Prénom" });
  const majAffichage = () => { const s = separerNom(e.texte); affichage.textContent = e.texte.trim() ? "→ " + nomAffiche(s) : "Nom manquant"; };
  champ.addEventListener("input", () => { e.texte = champ.value; e.aVerifier = false; li.classList.remove("douteux"); majAffichage(); majCompte(); });
  const retirer = h("button", { type: "button", class: "retirer", "aria-label": "Retirer cette case" }, "✕");
  const li = h("li", { class: "tuile-apercu" + (e.aVerifier ? " douteux" : "") + (e.retire ? " retiree" : "") },
    h("div", { class: "cadre-photo" }, photo(e.photo, "vignette"), retirer,
      h("button", { type: "button", class: "retablir", onclick: () => basculer(false) }, "Rétablir")),
    champ, affichage,
    e.sansPhoto ? h("span", { class: "sans-photo-etiquette" }, "Photo absente ?") : null);
  function basculer(retire) {
    e.retire = retire;
    li.classList.toggle("retiree", retire);
    champ.disabled = retire;
    majCompte();
  }
  retirer.addEventListener("click", () => basculer(true));
  e.basculer = basculer;
  champ.disabled = e.retire;
  majAffichage();
  return li;
}
