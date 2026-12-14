# FitTrack (hors ligne + synchro PC ↔ téléphone)

Suivi musculation 100 % local, interface HTML brute : poids (import du Google Sheet), séances, surcharge progressive, mensurations, photos côte à côte.
Python 3 (déjà sur Debian) + SQLite + openssl. Rien ne sort de ton réseau.

## Lancer sur le PC
    ./run.sh        # ouvre http://localhost:8765 ; affiche aussi les adresses/code pour le téléphone

## Comment marche le hors ligne
Chaque appareil (PC, téléphone) garde **sa propre copie** des données (navigateur, IndexedDB) : tout marche sans réseau.
Dès que l'appareil joint le PC (même Wi-Fi, serveur lancé), il se synchronise tout seul (au lancement, toutes les 30 s,
après chaque saisie). Règle en cas de conflit : la modification la plus récente gagne, enregistrement par enregistrement.
Le PC garde la copie de référence dans `data/` (sauvegarde = copier ce dossier).

## Configurer le téléphone (une seule fois)
Le navigateur n'autorise le mode hors ligne que sur du HTTPS de confiance, d'où un petit certificat local.
1. PC : `./run.sh`, puis note l'adresse `https://<nom-du-pc>.local:8766` et le **code d'appairage** (aussi dans Réglages).
   (Si le nom .local ne répond pas : `sudo apt install avahi-daemon`, ou utilise l'adresse IP.)
2. iPhone (même Wi-Fi) : Safari → `https://<adresse>:8766/ca.pem` → accepter l'avertissement → Autoriser.
   Réglages → « Profil téléchargé » → Installer ; puis Réglages → Général → Informations → Réglages des certificats → activer *FitTrack Local CA*.
3. Rouvre `https://<adresse>:8766` → Partager → **Sur l'écran d'accueil** (important : sinon iOS peut effacer les données locales après 7 jours).
4. Ouvre l'icône FitTrack → Réglages → saisis le code d'appairage. Le badge en haut passe à « ● synchronisé ».
Android/Chrome : même principe (installer `ca.pem` comme certificat CA), puis « Installer l'application ».

## Notes
- Sécurité : accès réseau protégé par le code d'appairage ; le PC lui-même (localhost) n'en a pas besoin.
- Photos : réduites à 1800 px ; envoyées au PC à la synchro. HEIC : l'iPhone convertit tout seul ; sur Debian `sudo apt install libheif-examples`.
- Horloges : l'appli recale l'heure du téléphone sur celle du PC à chaque synchro pour que « le plus récent gagne » soit fiable.
- Sauvegarde de secours : Réglages → Exporter (JSON).
- Options : `python3 app.py --port 9000 --https-port 9001`, `--no-https` (PC seul).

## Import du Google Sheet (onglet Poids)
Dans Google Sheets : Fichier → Télécharger → Microsoft Excel (.xlsx) (ou CSV), puis onglet Poids → Importer.
Colonnes lues : « Date », « Poids (kg) » et « Steps » (onglet « Suivi Quotidien » si présent). Les jours sans poids sont ignorés,
les dates déjà présentes sont remplacées.
