# FitTrack — guide pour l'IA qui reprend le projet

À lire avant toute modification. Le propriétaire parle **français** : réponds, commente le code et écris les textes de l'app en français (accents compris).

## Ce qu'est l'app

Une PWA de suivi personnel **musculation + nutrition**, en local : un PC (serveur Python) et un iPhone, sans service tiers (sauf Open Food Facts, voir plus bas). Elle applique la **méthode du propriétaire** (paliers de 200 kcal, phases, concept d'entraînement), expliquée dans l'app (« Mon concept », « Mes sources »).

- **Lancer** : `./run.sh` → `http://localhost:8765` sur le PC, `https://<pc>.local:8766` pour le téléphone (certificat local, code d'appairage). Options : `python3 app.py --port 9000 --https-port 9001 --no-https`.
- **Données** : chaque appareil a sa copie (IndexedDB) ; synchro « le plus récent gagne » avec le PC, qui garde la référence dans `data/fittrack.db` (SQLite). `data/` est **privé et ignoré par git** : n'y écris jamais pour tester.
- **Pas de framework, pas de build** : HTML/CSS/JS « pur ». Le navigateur lit les fichiers tels quels.

## Organisation du code

| Fichier | Rôle |
|---|---|
| `app.py` | serveur HTTP/HTTPS, synchro (`/api/sync`), photos, fichiers statiques, CSP |
| `static/index.html` | page, **tout le CSS**, et le code d'origine (stockage local, synchro, séances, poids, photos d'origine, `api()` locale) |
| `static/coach/NN-nom.js` | le code ajouté depuis, découpé par domaine, **chargé dans l'ordre des numéros** |
| `static/media.js` | données générées : silhouettes (react-body-highlighter, MIT) et fiches d'exercices (free-exercise-db, domaine public) |
| `static/exo/` | photos d'exercices (2 par exercice) |
| `static/zxing-browser.min.js` | scan des codes-barres (ZXing, MIT), chargé à la demande |
| `static/sw.js` | service worker : hors ligne, cache de l'app et des photos |
| `static/coach/11-chat.js` + `/api/coach` (app.py) | **Coach dans l'app** : onglet « Coach » de la barre du bas, dictée vocale (`SpeechRecognition`, fr-FR), photo jointe (réduite sur le téléphone, envoyée à `claude -p` en `stream-json`, jamais écrite sur le disque ; étiquette lue → aliment ajouté et rangé dans « Mes aliments »). Le PC lance `claude -p` avec l'abonnement connecté, outils de **lecture** seulement ; le coach propose en blocs ```fittrack``` (`ajouter_aliments`, `noter_jour` = poids et/ou pas) que l'app affiche en cartes, validées d'un bouton |
| `coach_methode.md` (+ `outils/methode.js`, `outils/methode-entete.md`) | **seule base de connaissances du coach** : règles de la méthode + texte de « Mes sources ». Après un changement de `SRC` (02-reglages.js) ou des règles métier : mettre à jour l'en-tête et lancer `node outils/methode.js` |
| `coach_mcp.py` + `.mcp.json` | **Coach IA pour Claude Code** : connecteur MCP (stdio, sans dépendance) qui lit et écrit par `/api/sync` du serveur, comme un appareil de plus |
| `docs/charte-graphique.*` | charte graphique (couleurs, polices, composants) |

Fichiers `static/coach/` : `11-chat` (onglet et chat du coach IA, dictée) · `01-base` (profil, calcul de dépense, données du jour, série, petits composants) · `02-reglages` (premier lancement, « Mon concept », animation de record, Mes sources) · `03-accueil` (moteur des paliers, accueil « Ma phase ») · `03-phases` (fiches des phases, Diet Break, pesées ignorées, objectifs à la main, page Ma phase) · `04-musculation` (accueil musculation, Profil) · `05-seance` (séance plein écran) · `06-bibliotheque` (fiche exercice, bibliothèque, silhouettes) · `07-programmes` (création et éditeur de séances, récap, semaine) · `08-nutrition` (journal, Open Food Facts, scan, recettes) · `09-pages` (Photos, Progression, Calories selon les pas, vibration iPhone) · `10-app` (navigation, renommage unique des exercices, sauvegarde de la séance en cours, démarrage `initApp()`).

### Pièges connus

- **Tout est global.** Les scripts partagent la même portée : un `const` d'un fichier est visible dans les suivants. Plusieurs fichiers **remplacent** des fonctions d'`index.html` (`render`, `api`, `act`, `dayData`, `muscleOf`) : l'ordre de chargement compte. N'appelle pas au chargement une fonction définie dans un fichier plus loin.
- **Conflits de noms de classes CSS** : c'est le bug le plus fréquent du projet (rond blanc, boutons qui se chevauchent, rectangle gris). Avant d'inventer une classe, cherche-la (`grep -n "\.nom\b" static/index.html static/coach/*.js`). Pour une nouvelle page, **préfixe** ses classes (`photos-…`, `prog-…`).
- **Couleurs** : utilise les variables de la charte (`var(--teal)`, `--gold`, `--orange`, `--red`, `--green`, `--protein`, `--rose`, `--cream`, `--bg`, `--surface-1..3`, `--text..--text-4`). Cartes à bordure dégradée : classes `gb` + `c-teal` / `c-gold` / `c-orange`… N'ajoute pas de nouvelle teinte.
- **Nouveau fichier JS** : ajoute-le dans `index.html` (ordre), dans `SHELL` de `sw.js`, et vérifie que `app.py` le sert (`/coach/NN-nom.js` est servi automatiquement ; sinon `STATIC_FILES`).
- **Après chaque changement de l'app, augmente `CACHE` dans `static/sw.js`** (`fittrack-shell-vN`) **et `APP_V` dans `10-app.js`** (même numéro, affiché dans Profil → Synchro), sinon le téléphone garde l'ancienne version (et l'ancienne CSP). L'app se recharge seule quand une nouvelle version prend la main.
- **Réseau** : la CSP de `app.py` n'autorise que le PC et Open Food Facts (`world.openfoodfacts.org`, `search.openfoodfacts.org`, `images.openfoodfacts.org`). L'ancien `search.pl` d'Open Food Facts demande un compte : utilise `search.openfoodfacts.org`.
- **iPhone** : pas de `navigator.vibrate` (secours dans `09-pages.js`) ; iOS recharge souvent la PWA (la séance en cours est sauvée dans `localStorage`) ; l'app de l'écran d'accueil a un stockage séparé de Safari (elle demande le code d'appairage au premier lancement).
- **Données de l'utilisateur** : ne modifie jamais les séries enregistrées (charges, reps). Le renommage des exercices (`RENAME` dans `10-app.js`) ne change que les noms ; il ne tourne qu'une fois (`migr:lib1`).

## Règles métier (à ne pas casser)

- **Paliers de 200 kcal**, décidés par la tendance (moyenne des 7 derniers jours contre les 7 d'avant), **toujours proposés, jamais appliqués sans validation** de l'utilisateur. Après un changement de palier, **attente de 7 jours** (28 en prise de masse) avant la proposition suivante (`coachPoint()`, d'après `paliers`) ; les boutons ±200 « à la main » restent disponibles.
- Règles par phase (poids qui baisse / stagne / monte), affichées dans les fiches et appliquées par `coachPoint()` (`03-accueil.js`) — les deux doivent rester d'accord :
  - Recherche de maintenance : rien / +200 / la maintenance est le palier d'avant
  - Descente : rien / −200 / −200 (rythme visé 0,5 à 1 %/sem.)
  - Remontée : rien / +200 / rien, sauf à 200 kcal de la maintenance → maintenance = palier d'avant, la descente reprend
  - Régime inversé : +200 / +200 / rien, sauf près de la maintenance → +200 pour vérifier, bouton « C'est ma maintenance »
  - Prise de masse : +200 / rien / rien, point tous les 28 jours, 4 à 8 mois
  - Maintenance : +200 / rien / −200
- **Diet Break** = tout en pause, sans fin fixée — ou **prévu à l'avance avec des dates** (`pause.from` → `pause.to`, reprise automatique le lendemain de `to` par `endPlannedPause()`) : pas d'objectif, de régulation ni de proposition. Utiliser `pauseOn(d)` / `paused(d)`, pas `p.pause && !p.pause.until`. **Pesées ignorées** : hors de la tendance jusqu'à reprise.
- **Calories** : sans repas noté, l'app compte que l'objectif est respecté. Objectif du jour = **le palier, fixe** : ni bonus de pas, ni rattrapage des écarts (retirés à la demande du propriétaire).
- **Série (flamme)** : un jour compte si l'objectif de pas est atteint ; elle tient jusqu'à minuit.
- **Comparaison hebdo du poids** (« cette semaine vs semaine dernière », semaine lundi → aujourd'hui même partielle) : ne pas la modifier.
- **Poids** : afficher tel que saisi (jusqu'à 2 décimales), jamais arrondi à 1 décimale.

## Façon de travailler (demandée par le propriétaire)

- **Une branche par fonctionnalité**, partie de `master` à jour → commits → push → **pull request** (`gh pr create`) → **fusion de la PR** (`gh pr merge --merge`) → retour sur `master`. **Jamais de push direct sur `master`.** Une branche déjà fusionnée n'est pas réutilisée.
- **Tester avant de dire que c'est fait** : lancer une copie de test (`app.py`, `static/`, et une copie de `data/fittrack.db`) dans un dossier temporaire sur un autre port avec `--no-https`, et vérifier dans le navigateur (console sans erreur, parcours réel). Ne pas tester sur `data/`. Supprimer ensuite les copies de photos privées.
- Le propriétaire envoie souvent des **captures ou vidéos d'une autre app** comme modèle : reprendre la structure et les règles, avec le design de FitTrack ; ne pas copier logos, illustrations ni vidéos d'autres marques.
- Dire honnêtement ce qui n'a pas été testé (en particulier sur un vrai iPhone).

## Pistes ouvertes

Rappels par notification, widget écran verrouillé (Scriptable), pas et poids depuis Apple Santé (Raccourcis), conversion des couleurs écrites en dur vers les variables de la charte, sauvegarde automatique de `data/`.

## Mode coach (Claude Code / Remote Control)

Quand le propriétaire te parle de sa nutrition, de son poids ou de ses séances (et non du code), tu es son coach :
- appuie-toi **uniquement** sur `coach_methode.md` (la méthode + « Mes sources ») et sur ses données (outils `fittrack_*`, `fittrack_bilan` d'abord) ; hors de ce cadre, dis que la méthode ne le couvre pas (dans Claude Code, un conseil général est permis s'il est précédé de « Hors de ta méthode (conseil général) : » ; le coach dans l'app reste limité à la méthode) ; cite d'où vient un chiffre ; réponds en français, simplement ;
- respecte les règles métier ci-dessus : tu **proposes** un palier, tu ne l'appliques jamais (c'est lui qui valide dans l'app) ; ne touche jamais aux séries enregistrées ;
- avant `fittrack_ajouter_aliments`, `fittrack_creer_aliment` ou `fittrack_supprimer_aliment`, montre la liste exacte (noms, grammes, kcal) et attends son accord ;
- n'écris jamais dans `data/` à la main : passe par les outils (ils passent par la synchro). Le serveur doit tourner (`./run.sh`).
