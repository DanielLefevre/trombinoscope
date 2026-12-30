// Écran « Réglages » : limites quotidiennes, sauvegarde dans un fichier, restauration.
import * as db from "../db.js";
import { pluriel } from "../modele.js";
import { quotasDuJour, borner, DEFAUTS } from "../reglages.js";
import { creerSauvegarde, partagerFichier, lireFichier, ouvrirChiffre, restaurer, ErreurSauvegarde } from "../sauvegarde.js";
import { h, feuille, formulaire, confirmer, toast } from "../ui.js";
import { aller, rafraichir } from "../routeur.js";
import { archiverClassesActuelles } from "./annee.js";

const dateLongue = (ms) => new Date(ms).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const taille = (octets) => octets < 1e6 ? `${Math.max(1, Math.round(octets / 1e3))} ko` : `${(octets / 1e6).toFixed(1).replace(".", ",")} Mo`;

function depuis(ms) {
  if (!ms) return "Jamais";
  const j = Math.floor((Date.now() - ms) / 86400000);
  const quand = j <= 0 ? "aujourd'hui" : j === 1 ? "hier" : `il y a ${j} jours`;
  return `${dateLongue(ms)} (${quand})`;
}

// Réglage numérique avec boutons − et + (utilisable d'une main).
function compteur({ cle, valeur, pas, libelle, aide, utilise }) {
  const entree = h("input", { class: "champ nombre", type: "text", inputmode: "numeric", pattern: "[0-9]*", value: String(valeur), "aria-label": libelle });
  const etat = h("p", { class: "petit" });
  let actuel = valeur;
  const afficherEtat = () => { etat.textContent = `Aujourd'hui : ${utilise} sur ${actuel}`; };
  async function fixer(v) {
    const n = borner(cle, v);
    entree.value = String(n);
    if (n === actuel) return;
    actuel = n;
    afficherEtat();
    try { await db.ecrireReglage(cle, n); } catch (e) { console.error(e); toast("Le réglage n'a pas pu être enregistré."); }
  }
  entree.addEventListener("change", () => fixer(entree.value));
  entree.addEventListener("keydown", (ev) => { if (ev.key === "Enter") entree.blur(); });
  afficherEtat();
  return h("div", { class: "reglage" },
    h("div", { class: "reglage-titre" }, libelle),
    h("div", { class: "reglage-ligne" },
      h("button", { type: "button", class: "btn pas", "aria-label": `${libelle} : moins ${pas}`, onclick: () => fixer(actuel - pas) }, "−"),
      entree,
      h("button", { type: "button", class: "btn pas", "aria-label": `${libelle} : plus ${pas}`, onclick: () => fixer(actuel + pas) }, "+")),
    h("p", { class: "petit" }, aide), etat);
}

// ————— Sauvegarde guidée dans une fenêtre (proposée avant un import) —————
// Renvoie true si le fichier a été enregistré.
export async function assistantSauvegarde() {
  const protege = h("input", { type: "checkbox", checked: true });
  const ok = await feuille({
    titre: "Sauvegarde",
    message: "Classes, photos, progression et historique, dans un fichier à garder dans « Sur mon iPhone ».",
    contenu: h("label", { class: "case" }, protege, h("span", {}, "Protéger par un mot de passe (recommandé)")),
    actions: [{ texte: "Continuer", style: "principal" }],
  });
  if (!ok) return false;
  let mdp = "";
  if (protege.checked) {
    const v = await formulaire({
      titre: "Mot de passe de la sauvegarde",
      champs: [
        { nom: "mdp", libelle: "Mot de passe", type: "password" },
        { nom: "conf", libelle: "Confirmer", type: "password" },
      ],
      valider: "Continuer",
    });
    if (!v) return false;
    if (v.mdp.length < 4) { toast("Mot de passe trop court (4 caractères minimum)"); return false; }
    if (v.mdp !== v.conf) { toast("Les deux mots de passe sont différents"); return false; }
    mdp = v.mdp;
  }
  let s;
  try {
    s = await creerSauvegarde(mdp);
  } catch (e) {
    console.error(e);
    toast("La sauvegarde n'a pas pu être préparée.");
    return false;
  }
  // Le partage doit partir directement du toucher (exigence d'iOS) : bouton dans la fenêtre.
  return !!(await feuille({
    titre: "Fichier prêt",
    message: `${pluriel(s.classes, "classe")}, ${pluriel(s.eleves, "élève")} (${taille(s.fichier.size)})` + (s.chiffre ? ", protégé par mot de passe." : "."),
    contenu: (fermer) => h("div", {},
      h("ol", { class: "etapes" },
        h("li", {}, "Touchez « Enregistrer le fichier »."),
        h("li", {}, "Choisissez « Enregistrer dans Fichiers »."),
        h("li", {}, "Choisissez « Sur mon iPhone », puis « Enregistrer ».")),
      h("button", {
        type: "button", class: "btn principal large",
        onclick: async () => {
          try {
            if (await partagerFichier(s.fichier)) { toast("Sauvegarde enregistrée"); fermer(true); }
          } catch (e) {
            console.error(e);
            toast("Le fichier n'a pas pu être enregistré.");
          }
        },
      }, "📤 Enregistrer le fichier")),
  }));
}

// ————— Restauration (aussi proposée sur l'accueil vide) —————
async function restaurerDepuis(fichier) {
  let contenu;
  try {
    const lu = await lireFichier(fichier);
    if (lu.chiffre) {
      while (!contenu) {
        const v = await formulaire({
          titre: "Sauvegarde protégée",
          champs: [{ nom: "mdp", libelle: "Mot de passe de la sauvegarde", type: "password" }],
          valider: "Ouvrir",
        });
        if (!v) return;
        try { contenu = await ouvrirChiffre(lu.enveloppe, v.mdp); } catch (e) {
          if (e instanceof ErreurSauvegarde) toast(e.message); else throw e;
        }
      }
    } else contenu = lu.contenu;
  } catch (e) {
    console.error(e);
    toast(e instanceof ErreurSauvegarde ? e.message : "Impossible de lire ce fichier.");
    return;
  }
  const actuels = await db.exporterTout();
  const ok = await feuille({
    titre: "Restaurer cette sauvegarde ?",
    message: `Sauvegarde du ${contenu.creeLe ? dateLongue(contenu.creeLe) : "?"} : ` +
      `${pluriel(contenu.classes.length, "classe")}, ${pluriel(contenu.eleves.length, "élève")}. ` +
      (actuels.eleves.length
        ? `Les données actuelles (${pluriel(actuels.classes.length, "classe")}, ${pluriel(actuels.eleves.length, "élève")}) seront remplacées.`
        : ""),
    actions: [{ texte: "Restaurer", style: actuels.eleves.length ? "danger" : "principal" }],
  });
  if (!ok) return;
  try {
    await restaurer(contenu);
  } catch (e) {
    console.error(e);
    toast(e?.name === "QuotaExceededError" ? "Espace insuffisant : rien n'a été modifié." : "La restauration a échoué : rien n'a été modifié.");
    return;
  }
  toast("Sauvegarde restaurée");
  aller("#/");
}

export function boutonRestaurer(texte = "Restaurer une sauvegarde…", classe = "btn large") {
  const entree = h("input", { type: "file", hidden: true });
  entree.addEventListener("change", () => {
    const f = entree.files[0];
    entree.value = "";
    if (f) restaurerDepuis(f);
  });
  return h("label", { class: classe }, texte, entree);
}

export async function ecranReglages() {
  const q = await quotasDuJour();
  const r = q.reglages;

  // Sauvegarde : 1) préparer le fichier, 2) le confier à iOS par un second toucher (exigé par iOS).
  const zoneSauvegarde = h("div", {});
  const protege = h("input", { type: "checkbox", checked: true });
  const derniere = h("p", { class: "petit" }, `Dernière sauvegarde : ${depuis(r.derniereSauvegarde)}`);

  function etapePreparer() {
    zoneSauvegarde.replaceChildren(
      h("label", { class: "case" }, protege, h("span", {}, "Protéger par un mot de passe (recommandé)")),
      h("button", { type: "button", class: "btn principal large", onclick: preparer }, "Créer une sauvegarde"));
  }

  async function preparer(ev) {
    const bouton = ev.currentTarget;
    let mdp = "";
    if (protege.checked) {
      const v = await formulaire({
        titre: "Mot de passe de la sauvegarde",
        champs: [
          { nom: "mdp", libelle: "Mot de passe", type: "password" },
          { nom: "conf", libelle: "Confirmer", type: "password" },
        ],
        valider: "Continuer",
      });
      if (!v) return;
      if (v.mdp.length < 4) { toast("Mot de passe trop court (4 caractères minimum)"); return; }
      if (v.mdp !== v.conf) { toast("Les deux mots de passe sont différents"); return; }
      mdp = v.mdp;
    }
    bouton.disabled = true;
    bouton.textContent = "Préparation…";
    let s;
    try {
      s = await creerSauvegarde(mdp);
    } catch (e) {
      console.error(e);
      toast("La sauvegarde n'a pas pu être préparée.");
      etapePreparer();
      return;
    }
    zoneSauvegarde.replaceChildren(
      h("p", {}, `Fichier prêt : ${pluriel(s.classes, "classe")}, ${pluriel(s.eleves, "élève")} (${taille(s.fichier.size)})` +
        (s.chiffre ? ", protégé par mot de passe." : ".")),
      h("ol", { class: "etapes" },
        h("li", {}, "Touchez « Enregistrer le fichier »."),
        h("li", {}, "Choisissez « Enregistrer dans Fichiers »."),
        h("li", {}, "Choisissez « Sur mon iPhone » (pas iCloud Drive), puis « Enregistrer ».")),
      h("button", {
        type: "button", class: "btn principal large",
        onclick: async () => {
          try {
            if (await partagerFichier(s.fichier)) {
              toast("Sauvegarde enregistrée");
              derniere.textContent = `Dernière sauvegarde : ${depuis(Date.now())}`;
              etapePreparer();
            }
          } catch (e) {
            console.error(e);
            toast("Le fichier n'a pas pu être enregistré.");
          }
        },
      }, "📤 Enregistrer le fichier"),
      h("button", { type: "button", class: "btn large", onclick: etapePreparer }, "Annuler"));
  }
  etapePreparer();

  async function remettreParDefaut() {
    const ok = await confirmer("Limites par défaut ?", `${DEFAUTS.nouveauxParJour} nouveaux et ${DEFAUTS.revisionsParJour} révisions par jour.`, "Rétablir");
    if (!ok) return;
    await db.ecrireReglage("nouveauxParJour", DEFAUTS.nouveauxParJour);
    await db.ecrireReglage("revisionsParJour", DEFAUTS.revisionsParJour);
    rafraichir();
  }

  return {
    titre: "Réglages",
    contenu: h("div", {},
      h("h2", { class: "section" }, "Limites par jour"),
      h("section", { class: "carte" },
        compteur({ cle: "nouveauxParJour", valeur: r.nouveauxParJour, pas: 1, libelle: "Nouveaux élèves par jour", utilise: q.faits.nouveaux,
          aide: "Élèves jamais révisés présentés chaque jour, toutes classes confondues." }),
        compteur({ cle: "revisionsParJour", valeur: r.revisionsParJour, pas: 10, libelle: "Révisions par jour", utilise: q.faits.revisions,
          aide: "Au-delà, les révisions sont reportées au lendemain (les plus en retard passent d'abord)." }),
        h("button", { type: "button", class: "btn lien", onclick: remettreParDefaut }, "Rétablir les valeurs par défaut")),

      h("h2", { class: "section" }, "Année scolaire"),
      h("section", { class: "carte" },
        h("p", {}, "À la rentrée, avant d'importer les nouveaux trombinoscopes : les classes actuelles passent dans « Années précédentes » et ne sont plus révisées. " +
          "Les élèves retrouvés dans les nouveaux PDF changent de classe en gardant leur progression. Rien n'est supprimé."),
        h("button", { type: "button", class: "btn large", onclick: async () => { if (await archiverClassesActuelles()) rafraichir(); } },
          "🎓 Archiver les classes actuelles…")),

      h("h2", { class: "section" }, "Sauvegarde"),
      h("section", { class: "carte" },
        h("p", {}, "Un fichier avec les classes, les photos, la progression et l'historique, à garder dans « Sur mon iPhone ». " +
          "Il permet de tout retrouver après un changement d'iPhone ou si l'icône de l'app est supprimée."),
        derniere,
        zoneSauvegarde,
        h("p", { class: "petit" }, "Le mot de passe protège le fichier s'il est copié ailleurs (par exemple dans la sauvegarde iCloud de l'iPhone). " +
          "Sans lui, la sauvegarde est illisible, même pour vous : notez-le.")),
      h("section", { class: "carte" },
        h("h2", {}, "Restaurer"),
        h("p", { class: "petit" }, "Remplace toutes les données de l'app par celles d'un fichier de sauvegarde."),
        boutonRestaurer()),
      h("a", { class: "lien-bas", href: "#/confidentialite" }, "🔒 Confidentialité et données"),
      h("p", { class: "petit centre" }, `Version ${self.VERSION}`),
    ),
    barre: [h("a", { class: "btn principal", href: "#/" }, "‹ Accueil")],
  };
}
