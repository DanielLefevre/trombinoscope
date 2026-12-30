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
- **Une seule sortie possible, à votre demande** : la sauvegarde (Réglages → Créer une sauvegarde). L'app prépare un fichier dans l'iPhone et le confie à la fenêtre de partage d'iOS ; c'est vous qui choisissez où l'enregistrer (« Sur mon iPhone » conseillé). Avec un mot de passe, le fichier est chiffré (AES-GCM 256 bits, clé dérivée par PBKDF2, 600 000 itérations) : sans le mot de passe, il est illisible.
- Sauvegarde iCloud : une app web ne peut pas s'en exclure elle-même. Deux possibilités pour l'empêcher : désactiver la sauvegarde iCloud de l'iPhone, ou activer la **protection avancée des données** (Réglages → [votre nom] → iCloud), qui chiffre la sauvegarde de bout en bout.

## Installer sur l'iPhone

1. Ouvrir l'adresse de l'app **dans Safari** (pas dans Chrome).
2. Toucher **Partager** (carré avec une flèche), puis **Sur l'écran d'accueil**, puis **Ajouter**.
3. Ouvrir Trombino **depuis l'icône**. Les quatre vérifications doivent passer à ✅. Rouvrez l'app une fois si « Stockage local durable » n'est pas encore coché.
4. Test : activer le **mode avion**, fermer l'app puis la rouvrir. Elle doit s'ouvrir normalement.

## Mode d'emploi

- **Importer** : sur l'accueil, touchez « Importer » et choisissez un ou plusieurs PDF d'École Directe (un par classe). Vérifiez l'aperçu : corrigez la classe, le professeur ou un nom ; ✕ retire une case. Puis touchez « Enregistrer ».
- **Réimporter une classe** : les élèves reconnus gardent leur progression, les nouveaux sont ajoutés, personne n'est supprimé.
- **Rentrée (nouvelle année)** : avant d'importer, ⚙️ Réglages → « 🎓 Archiver les classes actuelles… » (l'aperçu le propose aussi). Les classes de l'an dernier passent dans « Années précédentes » et ne sont plus révisées ; rien n'est supprimé. À l'import, chaque élève est cherché dans toutes les classes : un élève retrouvé (par exemple 5B → 4A) change de classe avec sa progression et son historique ; si sa photo a changé, il revient en révision dès aujourd'hui (« 📷 Nouvelle photo »). Deux élèves existants du même nom ne sont jamais fusionnés d'office : l'aperçu les signale en orange et demande lequel choisir. Une classe archivée dont tous les élèves sont retrouvés disparaît ; les élèves absents des nouveaux PDF restent dans leur classe archivée. Une sauvegarde est proposée juste avant d'enregistrer l'import.
- **Réviser** : « Tout réviser » (toutes les classes mélangées) ou « Réviser » dans une classe. Chaque séance contient les élèves à revoir et des nouveaux, dans la limite du jour fixée dans ⚙️ Réglages (par défaut 10 nouveaux et 100 révisions par jour, toutes classes confondues ; au-delà, les révisions les plus en retard passent d'abord et le reste attend le lendemain). Touchez la photo pour voir le prénom (le nom de famille est affiché en plus petit), puis répondez ; la note porte sur le prénom :
  - 😰 Raté : l'élève revient 3 à 5 cartes plus loin (🔄) ;
  - 😐 Difficile, 🙂 Bien, 😎 Facile : chaque bouton indique dans combien de temps l'élève reviendra.
  
  « ↶ » annule la dernière réponse. La séance se termine quand chaque élève a obtenu au moins « Difficile ».
- **Classes à apprendre en premier** : touchez une classe → Modifier → « ⭐ Apprendre en premier ». Les nouveaux élèves viennent d'abord de ces classes ; les révisions ne changent pas.
- **Élèves sans photo** (case vide ou silhouette « pas de photo ») : ils sont signalés dans l'aperçu, avec un bouton pour tous les retirer. Dans une classe : Modifier → « Supprimer les élèves sans photo ». Pendant une séance : ⋯ → Supprimer.
- **Corriger ou supprimer** : touchez une classe, puis un élève. « Modifier » permet de renommer la classe, de remettre sa progression à zéro ou de la supprimer.
- **📊 Statistiques** (lien en bas de l'accueil), inspirées d'Anki : aujourd'hui, régularité (calendrier et 30 derniers jours — touchez pour la valeur), prévisions à 30 jours et date à laquelle tous les élèves auront été vus, mémorisation, rétention (déjà vus et nouveaux à part), boutons de réponse, intervalles, pourcentage d’élèves appris par classe, élèves les plus oubliés. Filtre par classe. La fiche d'un élève montre son historique.
- **💾 Sauvegarde** : ⚙️ Réglages → « Créer une sauvegarde » → « Enregistrer le fichier » → « Enregistrer dans Fichiers » → **Sur mon iPhone** → Enregistrer. Pour restaurer (nouvel iPhone, app réinstallée) : « Restaurer une sauvegarde… » dans les Réglages ou sur l'accueil vide. La restauration remplace toutes les données. Un rappel s'affiche sur l'accueil si la dernière sauvegarde date de plus de 30 jours.
- **Attention** : supprimer l'icône Trombino de l'écran d'accueil efface toutes les données (d'où la sauvegarde).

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
| `tests/` | Tests automatiques (voir ci-dessous) |

## Tests

```
node tests/sm2.test.mjs                      # algorithme SM-2 et déroulement des séances
node tests/statistiques.test.mjs             # calculs des statistiques
node tests/audit-confidentialite.mjs         # relecture du code : aucun chemin d'envoi
node tests/serveur.js 8766 &                 # serveur de test avec le verrou sur toutes les réponses
node tests/serveur.js 8767 --sans-verrou &   # serveur simple, comme GitHub Pages
node tests/parcours-import.js                # import, aperçu, fusion, OCR hors connexion
node tests/parcours-seance.js                # séances, limites du jour, repassages, résultats, statistiques
node tests/parcours-corrections.js           # photos (ancien format, repassage), panne d'écriture, élèves sans photo
node tests/parcours-rentree.js               # rentrée : archivage, élèves retrouvés, homonymes, nouvelle photo
node tests/parcours-sauvegarde.js            # mise à niveau de la base, journal, sauvegarde et restauration (avec/sans mot de passe)
node tests/verrou.js http://localhost:8766   # tentatives réelles d'envoi : toutes bloquées
node tests/verrou.js http://localhost:8767
```

Note : `vendor/tesseract/worker.min.js` contient une petite correction locale (signalée en tête du fichier) pour pouvoir fournir le dictionnaire directement, sans téléchargement.
