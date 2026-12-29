# Band Studio Web · v0.3 (version légère)

Application de répétition musicale installable depuis Safari, hébergée sur GitHub Pages. Aucun serveur personnel ni modèle d'intelligence artificielle.

## Mettre à jour le dépôt existant (Debian WSL)

Télécharge l'archive dans Téléchargements. Depuis Debian :

```bash
unzip -o /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.3.zip -d /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.1
cd /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.1/BandStudio-Web
rm -f src/separate-worker.js src/ffmpeg.js
git add .
git commit -m "Band Studio v0.3 - lecteur leger et fichiers longs"
git push
```

Attends que le dernier workflow soit vert sur https://github.com/rielou/bandstudio-web/actions. Aucun build Rust : le déploiement est beaucoup plus léger. Ferme les anciennes instances de Band Studio, puis ouvre https://rielou.github.io/bandstudio-web/?v=03 dans Safari. Vérifie que **v0.3** s'affiche dans l'en-tête. Le site existant et l'icône d'accueil sont conservés.

## Fonctionnalités

- Import local de fichiers audio et vidéo depuis Fichiers ou Photos. MP3, WAV, M4A, MP4, MOV pris en charge pour l'analyse. Lecture native des autres formats compatibles avec Safari.
- Lecture directe du fichier original via une URL Blob locale, sans décoder le morceau entier. Pas de limite de durée codée ; la taille acceptable dépend du stockage, du navigateur et du format.
- Extraction d'un court extrait d'environ 40 secondes, directement depuis le fichier. Pour MP4/MOV/M4A non fragmentés, seuls les échantillons audio nécessaires sont lus, sans décoder la vidéo. MP3 et WAV sont extraits par tranches. Analyse automatique au début et possibilité de réanalyser un passage choisi.
- BPM et tonalité : estimations (avec incertitude sur les morceaux complexes, le tempo pouvant être détecté en moitié/double).
- Vitesse 50–150 % indépendamment de la tonalité ; transposition ±6 demi-tons. Lecture native pour la vitesse seule, AudioWorklet SoundTouchJS lorsqu'une transposition est demandée. Pas de rendu préalable de tout le morceau. Si la transposition est indisponible sur un navigateur, la vitesse native reste accessible.
- Lecture, pause, déplacement, boucle. Télécharger le fichier d'origine, non modifié. Pas d'export du fichier transposé dans cette version légère.
- Bibliothèque locale IndexedDB : les originaux existants sont conservés, même si les anciennes pistes séparées ne sont plus affichées. Les métadonnées sont mises à jour séparément des gros fichiers. Si le stockage échoue, l'écoute reste possible pendant la session. iOS peut purger les données du navigateur.
- Extrait de démonstration de 20 secondes intégré.
- Pas de séparation IA, de mixeur de pistes, de Demucs, de FFmpeg.wasm ou de téléchargement de modèles. Le cache des anciens modèles est retiré lors de la mise à jour ; les fichiers importés sont conservés.

## Vérification

Voir TESTING.md. Les tests de navigation ont été exécutés sur Chromium en format mobile et sur les médias de test générés. Le test sur l'iPhone réel doit être fait après la publication.

## Développement

```bash
npm ci
npm test
npm run build
python3 -m http.server 8080 --directory dist
```

Le build statique utilise SoundTouchJS (AudioWorklet, environ 74 Ko) et aucun moteur IA. Voir THIRD_PARTY.md. Les morceaux restent locaux et les membres du groupe ont chacun leur bibliothèque. Un lien YouTube n'est pas un lien direct vers un fichier audio : aucune conversion YouTube n'est intégrée.
