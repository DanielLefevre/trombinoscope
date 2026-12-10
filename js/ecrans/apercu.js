// Écran « Aperçu » : vérifier et corriger avant d'enregistrer (classe, professeur, noms, cases à retirer),
// voir qui est reconnu (et d'où il vient), trancher les homonymes.
import * as db from "../db.js";
import { h, photo, confirmer, toast, feuille } from "../ui.js";
import { aller, rafraichir } from "../routeur.js";
import { importEnCours } from "../import/etat.js";
import { classeExistante, enregistrerImport, contexteImport, associer, resumeClasse } from "../import/enregistrer.js";
import { pluriel, separerNom, nomAffiche } from "../modele.js";
import { boutonChoisirPdf } from "./import.js";
import { elevesSansPhoto } from "../photos.js";
import { archiverClassesActuelles } from "./annee.js";
import { assistantSauvegarde } from "./reglages.js";
import { lireReglages } from "../reglages.js";

let ecouteur = null; // une seule mise à jour active, même si l'écran est redessiné

export async function ecranApercu() {
  const brouillons = importEnCours.brouillons;
  if (!brouillons) { aller("#/"); return null; }
  const lisibles = brouillons.filter((b) => !b.erreur);
  if (ecouteur) { document.removeEventListener("apercu-change", ecouteur); ecouteur = null; }
  const ctx = await contexteImport();
  const nomClasse = (id) => { const c = ctx.parId.get(id); return c ? c.nom + (c.archive ? ` (${c.archive})` : "") : "?"; };
  associer(lisibles, ctx);

  const sections = await Promise.all(brouillons.map((b) => sectionClasse(b, ctx, nomClasse)));
  const total = () => lisibles.reduce((n, b) => n + b.eleves.filter((e) => !e.retire).length, 0);
  const bouton = h("button", { type: "button", class: "btn principal", onclick: enregistrer }, "");
  const majBouton = () => { const n = total(); bouton.textContent = `Enregistrer (${n})`; bouton.disabled = !n; };

  // Toute modification (nom, classe, case retirée, choix d'homonyme) : on refait les associations.
  ecouteur = () => {
    associer(lisibles, ctx);
    for (const b of lisibles) { b.eleves.forEach((e) => e.majStatut?.()); b.majResume?.(); }
    majBouton();
  };
  document.addEventListener("apercu-change", ecouteur);
  ecouteur();
  const finir = () => { document.removeEventListener("apercu-change", ecouteur); ecouteur = null; importEnCours.brouillons = null; };

  // Rentrée : des classes de l'an dernier portent le même nom que les nouvelles ?
  const memesNoms = [];
  for (const b of lisibles) { const ex = await classeExistante(b.classe, ctx.classes); if (ex) memesNoms.push(ex.nom); }
  const rentree = memesNoms.length ? h("section", { class: "carte rentree" },
    h("h2", {}, "🎓 Nouvelle année scolaire ?"),
    h("p", {}, `${memesNoms.join(", ")} ${memesNoms.length > 1 ? "existent" : "existe"} déjà. S'il s'agit des trombinoscopes de cette année, ` +
      "archivez d'abord les classes de l'an dernier : sinon, anciens et nouveaux élèves seront mélangés."),
    h("button", { type: "button", class: "btn principal large", onclick: async () => { if (await archiverClassesActuelles()) rafraichir(); } },
      "Archiver les classes actuelles…"),
    h("p", { class: "petit" }, "Même année (trombinoscope mis à jour) ? Enregistrez directement : la classe sera complétée.")) : null;

  async function enregistrer() {
    const sansClasse = lisibles.find((b) => !b.classe.trim() && b.eleves.some((e) => !e.retire));
    if (sansClasse) { toast(`Indiquez le nom de la classe (${sansClasse.fichier})`); return; }
    const doutes = lisibles.flatMap((b) => b.eleves).filter((e) => e.lien?.type === "homonyme" && !e.choix).length;
    if (doutes && !(await feuille({
      titre: `${pluriel(doutes, "homonyme")} à vérifier`,
      message: "Pour les cases en orange, choisissez l'élève correspondant. Sinon, ils seront ajoutés comme nouveaux élèves.",
      actions: [{ texte: "Ajouter comme nouveaux", style: "principal" }], annuler: "Vérifier",
    }))) return;

    // Sauvegarde proposée avant de modifier des données existantes.
    if (ctx.eleves.length) {
      const { derniereSauvegarde } = await lireReglages();
      if (!derniereSauvegarde || Date.now() - derniereSauvegarde > 3600000) {
        const choix = await feuille({
          titre: "Sauvegarder avant d'enregistrer ?",
          message: "Si l'import ne donne pas le résultat attendu, vous pourrez tout retrouver avec cette sauvegarde (⚙️ Réglages → Restaurer).",
          actions: [{ texte: "Sauvegarder d'abord", valeur: "oui", style: "principal" }, { texte: "Enregistrer sans sauvegarde", valeur: "non" }],
        });
        if (!choix) return;
        if (choix === "oui" && !(await assistantSauvegarde())) { toast("Import non enregistré : sauvegarde annulée"); return; }
      }
    }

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
    finir();
    const morceaux = [pluriel(bilan.classes, "classe enregistrée", "classes enregistrées")];
    if (bilan.ajoutes) morceaux.push(pluriel(bilan.ajoutes, "nouvel élève", "nouveaux élèves"));
    if (bilan.reconnus) morceaux.push(`${pluriel(bilan.reconnus, "élève reconnu", "élèves reconnus")} (progression gardée)`);
    toast(morceaux.join(" · "));
    aller("#/");
  }

  async function annuler() {
    if (await confirmer("Abandonner l'import ?", "Rien ne sera enregistré.", "Abandonner")) { finir(); aller("#/"); }
  }

  return {
    titre: "Aperçu",
    sousTitre: "Vérifiez avant d'enregistrer",
    contenu: h("div", {},
      rentree,
      h("p", { class: "petit infos" }, "Touchez un nom pour le corriger. ✕ retire une case (photo mal découpée, case en trop)."),
      sections,
      lisibles.length ? null : h("div", { class: "centre" }, boutonChoisirPdf("Choisir d'autres PDF", "btn large")),
    ),
    barre: [h("button", { type: "button", class: "btn", onclick: annuler }, "Annuler"), bouton],
  };
}

const signaler = () => document.dispatchEvent(new Event("apercu-change"));

async function sectionClasse(b, ctx, nomClasse) {
  if (b.erreur) {
    return h("section", { class: "carte erreur" }, h("h2", {}, "📄 " + b.fichier), h("p", {}, b.erreur));
  }
  const avis = h("p", { class: "avis" });
  const compte = h("p", { class: "petit" });
  const resume = h("p", { class: "petit" });

  async function majAvis() {
    const ex = await classeExistante(b.classe, ctx.classes);
    avis.hidden = !ex;
    if (ex) avis.textContent = `${ex.nom} existe déjà : elle sera complétée (progression gardée, personne n'est supprimé).`;
  }
  function majCompte() {
    const gardes = b.eleves.filter((e) => !e.retire);
    const doutes = gardes.filter((e) => e.aVerifier).length;
    compte.textContent = pluriel(gardes.length, "élève") + (doutes ? ` · ${doutes} à vérifier (en orange)` : "") +
      (b.eleves.length > gardes.length ? ` · ${b.eleves.length - gardes.length} retiré(s)` : "");
    signaler();
  }
  b.majResume = () => {
    const r = resumeClasse(b, ctx);
    const reconnus = r.meme + r.deplace;
    const morceaux = [];
    if (reconnus) morceaux.push(`${pluriel(reconnus, "élève reconnu", "élèves reconnus")}` + (r.deplace ? ` (dont ${r.deplace} d'une autre classe)` : ""));
    if (r.nouveau) morceaux.push(pluriel(r.nouveau, "nouveau", "nouveaux"));
    if (r.homonyme) morceaux.push(`${pluriel(r.homonyme, "homonyme")} à vérifier`);
    if (r.absents) morceaux.push(`${pluriel(r.absents, "élève absent", "élèves absents")} de ce PDF, conservé${r.absents > 1 ? "s" : ""}`);
    resume.textContent = morceaux.join(" · ");
  };

  const champClasse = h("input", { class: "champ" + (b.classeIncertaine ? " douteux" : ""), type: "text", value: b.classe, autocomplete: "off", spellcheck: "false" });
  champClasse.addEventListener("input", () => { b.classe = champClasse.value; champClasse.classList.remove("douteux"); });
  champClasse.addEventListener("change", async () => { await majAvis(); signaler(); });
  const champProf = h("input", { class: "champ", type: "text", value: b.prof, autocomplete: "off", spellcheck: "false", placeholder: "Mme Dupont" });
  champProf.addEventListener("input", () => { b.prof = champProf.value; });

  // Élèves sans vraie photo (case vide ou silhouette identique) : signalés, et retirables d'un coup.
  const sans = await elevesSansPhoto(b.eleves.map((e, i) => ({ id: i, photo: e.photo })));
  b.eleves.forEach((e, i) => { if (sans.has(i)) { e.sansPhoto = true; e.aVerifier = true; } });
  const tuiles = b.eleves.map((e) => tuileEleve(e, majCompte, nomClasse));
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
      avis, compte, resume, boutonSans),
    b.eleves.length ? h("ul", { class: "grille-apercu" }, tuiles)
      : h("p", { class: "carte" }, "Aucun élève trouvé dans ce fichier. Vérifiez qu'il s'agit bien d'un trombinoscope École Directe."),
  );
}

function tuileEleve(e, majCompte, nomClasse) {
  const affichage = h("span", { class: "tuile-nom petit" });
  const statut = h("div", { class: "statut" });
  const champ = h("input", { class: "champ champ-nom", type: "text", value: e.texte, autocomplete: "off", spellcheck: "false", placeholder: "NOM Prénom" });
  const majAffichage = () => { const s = separerNom(e.texte); affichage.textContent = e.texte.trim() ? "→ " + nomAffiche(s) : "Nom manquant"; };
  champ.addEventListener("input", () => { e.texte = champ.value; e.aVerifier = false; li.classList.remove("douteux"); majAffichage(); majCompte(); });
  const retirer = h("button", { type: "button", class: "retirer", "aria-label": "Retirer cette case" }, "✕");
  const li = h("li", { class: "tuile-apercu" + (e.aVerifier ? " douteux" : "") + (e.retire ? " retiree" : "") },
    h("div", { class: "cadre-photo" }, photo(e.photo, "vignette"), retirer,
      h("button", { type: "button", class: "retablir", onclick: () => basculer(false) }, "Rétablir")),
    champ, affichage, statut,
    e.sansPhoto ? h("span", { class: "sans-photo-etiquette" }, "Photo absente ?") : null);

  // Reconnu ? Venu d'une autre classe ? Homonyme : choix de l'élève correspondant.
  let signature = "";
  e.majStatut = () => {
    const l = e.lien;
    const sig = l ? `${l.type}|${l.eleve?.id || ""}|${l.candidats.map((x) => x.id).join(",")}|${e.choix || ""}` : "";
    li.classList.toggle("homonyme", !!l && (l.type === "homonyme" || (l.candidats.length > 1 && !!e.choix)));
    if (sig === signature) return;
    signature = sig;
    if (!l) { statut.replaceChildren(); return; }
    if (l.candidats.length > 1 || e.choix) {
      const choix = h("select", { class: "choix-homonyme", "aria-label": "Élève correspondant" },
        h("option", { value: "nouveau" }, "Nouvel élève"),
        l.candidats.map((x) => h("option", { value: x.id }, `= ${nomAffiche(x)} · ${nomClasse(x.classeId)}`)));
      choix.value = l.eleve ? l.eleve.id : "nouveau";
      choix.addEventListener("change", () => { e.choix = choix.value; signaler(); });
      statut.replaceChildren(h("span", { class: "petit orange" }, l.type === "homonyme" ? "⚠️ Homonymes : lequel ?" : "Homonyme choisi :"), choix);
    } else if (l.type === "meme") {
      statut.replaceChildren(h("span", { class: "petit vert" }, "✓ déjà dans la classe"));
    } else if (l.type === "deplace") {
      statut.replaceChildren(h("span", { class: "petit vert" }, `✓ reconnu · venait de ${nomClasse(l.eleve.classeId)}`));
    } else {
      statut.replaceChildren(h("span", { class: "petit" }, "nouvel élève"));
    }
  };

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
