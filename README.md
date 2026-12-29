# Band Studio Web · v0.4

Application de répétition musicale installable depuis Safari et hébergée sur GitHub Pages. Aucun serveur personnel ni modèle d'intelligence artificielle.

## Mettre à jour le dépôt existant (Debian WSL)

Télécharge l'archive dans Téléchargements. Depuis Debian :

```bash
unzip -o /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.4.zip -d /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.1
cd /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.1/BandStudio-Web
git add .
git commit -m "Band Studio v0.4 - audio uniquement"
git push
```

Attends que le dernier workflow soit vert sur https://github.com/rielou/bandstudio-web/actions. Ferme les anciennes instances de Band Studio, puis ouvre https://rielou.github.io/bandstudio-web/?v=04 dans Safari. Vérifie que **v0.4** s'affiche. Aucun changement de dépôt ni d'icône d'accueil nécessaire.

## Fonctionnalités

- Un seul bouton d'import pour les fichiers audio et vidéo. MP3, WAV, M4A, MP4, MOV. L'iPhone propose les sources compatibles dans son sélecteur.
- MP4/MOV ordinaires : extraction sans réencodage de la piste audio, de préférence AAC si plusieurs pistes existent ; stockage d'un fichier M4A ne contenant aucune image. Les vidéos sans son et les autres conteneurs vidéo non supportés sont refusés explicitement. Les MP4 fragmentés et certains codecs atypiques ne sont pas pris en charge.
- Les vidéos de v0.3 sont converties lors de leur prochaine ouverture, après validation de la lecture audio ; si la conversion ou l'enregistrement échoue, l'ancien fichier stocké est conservé. Les autres morceaux restent inchangés.
- Lecture native de l'audio, sans décoder un morceau entier en mémoire. Aucune durée maximale imposée par l'application ; la taille acceptable dépend du stockage, du navigateur et du format.
- Analyse automatique du BPM et de la tonalité : décodage de l'audio court ou d'un extrait d'environ 40 secondes. Nouveaux extraits MP4 avec l'index en tête du fichier, pour améliorer la compatibilité Safari. Lorsque le décodage échoue sur un fichier pourtant lisible, touche **Analyser par lecture (20 s)** ; un lecteur silencieux indépendant transmet le signal audio natif à l'analyseur. Garde l'application ouverte pendant ces vingt secondes. Cette méthode nécessite aussi Web Audio et peut échouer si le navigateur bloque l'accès au signal. BPM et tonalité restent des estimations.
- Vitesse 50–150 % indépendamment de la tonalité ; transposition ±6 demi-tons. Lecture native pour la vitesse seule, AudioWorklet SoundTouchJS lorsqu'une transposition est demandée.
- Lecture, pause, déplacement, boucle. Télécharger l'audio enregistré, non modifié. Pas d'export du fichier transposé.
- Bibliothèque locale IndexedDB. Les imports restent sur l'appareil, non partagés avec les autres membres. iOS peut purger les données du navigateur : conserve tes originaux. En cas de stockage plein, lecture possible pendant la session.
- Extrait de démonstration intégré. Pas de séparation IA, de Demucs ni de téléchargement de modèles.

## Développement

```bash
npm ci
npm test
npm run build
python3 -m http.server 8080 --directory dist
```

Voir TESTING.md et THIRD_PARTY.md. Aucun téléchargement de musique à partir d'un lien YouTube n'est intégré.
