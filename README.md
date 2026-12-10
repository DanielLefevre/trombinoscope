# Trombino

App pour mémoriser les noms et visages de ses élèves à partir des trombinoscopes PDF d'École Directe.
Elle s'installe sur l'écran d'accueil de l'iPhone et fonctionne sans connexion.

## Confidentialité

- **Ce dépôt ne contient que le programme.** Aucune photo ni aucun nom d'élève réel n'y figure. Les PDF de `demo/` sont fictifs : visages dessinés, noms inventés.
- Les trombinoscopes importés restent **dans l'iPhone**, dans le stockage local de l'app.
- **Double verrou** contre tout envoi :
  1. la règle de sécurité de `index.html` (`connect-src 'none'`) interdit à la page toute requête réseau ;
  2. le service worker (`sw.js`) refuse toute requête vers un autre site et toute requête qui envoie des données.
- Aucune bibliothèque chargée depuis un autre site, aucune statistique, aucune publicité. La lecture des PDF et l'OCR tournent dans l'iPhone, même en mode avion.
- Sauvegarde iCloud : une app web ne peut pas s'en exclure elle-même. Deux possibilités pour l'empêcher : désactiver la sauvegarde iCloud de l'iPhone, ou activer la **protection avancée des données** (Réglages → [votre nom] → iCloud), qui chiffre la sauvegarde de bout en bout.

## Installer sur l'iPhone

1. Ouvrir l'adresse de l'app **dans Safari** (pas dans Chrome).
2. Toucher **Partager** (carré avec une flèche), puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvrir Trombino **depuis l'icône**. Les quatre vérifications doivent passer à ✅. Rouvrez l'app une fois si « Stockage local durable » n'est pas encore coché.
4. Test : activer le **mode avion**, fermer l'app puis la rouvrir. Elle doit s'ouvrir normalement.

## Mises à jour

Quand une nouvelle version est publiée, un bandeau bleu « Nouvelle version disponible » apparaît. Il suffit de toucher **Mettre à jour**. Vos données sont conservées.

## Contenu du dépôt

| Fichier | Rôle |
|---|---|
| `index.html`, `css/`, `js/` | L'app |
| `sw.js` | Fonctionnement hors connexion et second verrou |
| `manifest.webmanifest`, `icons/` | Icône et nom sur l'écran d'accueil |
| `demo/` | Faux trombinoscopes de test |
| `vendor/` | pdf.js (lecture des PDF) et Tesseract (OCR) avec le dictionnaire français, intégrés : rien n'est téléchargé ailleurs |
| `outils/` | Scripts qui génèrent les faux trombinoscopes et les icônes |
| `tests/` | Tests automatiques : `node tests/sm2.test.mjs` ; puis `node tests/serveur.js 8766` et `node tests/parcours-import.js`, `node tests/parcours-seance.js` |

Note : `vendor/tesseract/worker.min.js` contient une petite correction locale (signalée en tête du fichier) pour pouvoir fournir le dictionnaire directement, sans téléchargement.
