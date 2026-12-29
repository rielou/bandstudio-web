# Band Studio Web · v0.2

Une application de répétition musicale installable depuis Safari, hébergée sur GitHub Pages. Aucun traitement audio n'est effectué par un serveur.

## Installation sur GitHub (Windows + Debian WSL)

1. Crée un nouveau dépôt GitHub **bandstudio-web**, **public** et vide (sans README, .gitignore ni licence automatique). La version gratuite de GitHub Pages nécessite un dépôt public. Seul le code de l'application et l'extrait de démonstration sont publiés, jamais les morceaux importés.
2. Extrais cette archive ZIP dans Téléchargements. Sous Debian, ouvre le dossier contenant ce README. Par exemple :

```bash
cd /mnt/c/Users/hp/Downloads/BandStudio-Web-v0.2/BandStudio-Web
git init
git add .
git commit -m "Band Studio Web v0.2"
git branch -M main
git remote add origin https://github.com/rielou/bandstudio-web.git
git push -u origin main
```

3. Sur le nouveau dépôt GitHub, ouvre **Settings → Pages → Build and deployment → Source → GitHub Actions**.
4. Si nécessaire, ouvre **Actions → Build and deploy Band Studio Web → Run workflow** puis choisis **main**. Attends que les jobs build et deploy soient verts. La première compilation Rust peut prendre plusieurs dizaines de minutes.
5. Le site sera alors disponible à l'adresse **https://rielou.github.io/bandstudio-web/** (si tu as utilisé ce nom de compte/dépôt).
6. Sur iPhone : ouvrir le site dans **Safari → Partager → Sur l'écran d'accueil**.

Aucun PC à laisser allumé, pas d'abonnement à un hébergeur, pas d'AltStore. Le site est statique ; Internet est nécessaire pour le premier accès et les téléchargements de modèles. Si Safari conserve le cache, l'application et les pistes déjà enregistrées sont accessibles hors ligne. iOS peut purger ce cache et la bibliothèque ; exporte les pistes importantes.

## Mise à jour v0.2

Le modèle CPU ONNX est proposé par défaut, car le moteur Demucs WebGPU s'est arrêté sur le site publié alors que le CPU a terminé les quatre pistes de l'extrait. Le CPU reste lent, surtout sur mobile. Les options GPU sont expérimentales. Les vidéos MP4/MOV non fragmentées sont démultiplexées localement en audio seul, sans charger leurs images ; FFmpeg.wasm est le secours pour les cas incompatibles. Le lecteur de l'original utilise le moteur média natif de Safari. Les erreurs sont affichées dans un diagnostic copiable. La détection et le mixeur ne changent pas.

Pour mettre à jour un dépôt existant, écraser les fichiers dans le dossier du projet (sans supprimer son dossier .git), puis git add, git commit et git push. Une fois la publication GitHub Actions verte, recharger le site et vérifier « v0.2 » dans l’en-tête. Le stockage IndexedDB est conservé.

## Utilisation

- **Choisir dans Fichiers** : sélecteur sans filtre d'extension, pour MP3, WAV, FLAC, M4A, MP4, MOV, etc. Le décodage natif est tenté d'abord, puis FFmpeg.wasm extrait l'audio si besoin. La vidéo elle-même n'est ni conservée ni envoyée.
- **Choisir une vidéo dans Photos** : sélecteur vidéo dédié.
- **Essayer un extrait de démonstration** : 20 secondes d'audio original inclus dans le site ; aucun fichier personnel à télécharger.
- **Séparation IA** : Demucs-rs via WebGPU, modèles 4 ou 6 pistes (voix, batterie, basse, autres ; le six pistes ajoute guitare et piano). Le navigateur doit prendre en charge WebGPU ; si ce n'est pas le cas, un modèle ONNX avec WebAssembly CPU à quatre pistes est proposé. La qualité, le temps de calcul et la compatibilité dépendent du navigateur, de la mémoire, du modèle et du morceau. La solution CPU peut être particulièrement lente. Les modèles sont téléchargés au premier usage et peuvent rester en cache. Les pistes "autres" regroupent les instruments non identifiés. Il ne s'agit pas d'une isolation parfaite de tous les instruments.
- **Mixer** : lecture synchronisée, volume, solo (S), mute (M), original/mix, boucle du morceau.
- **Réglages** : vitesse 50–150 %, transposition ±6 demi-tons. Appuie sur Appliquer. WSOLA et rééchantillonnage indépendants, avec alignement commun aux pistes. Les résultats restent approximatifs et peuvent présenter des artefacts.
- **BPM et tonalité** : estimations automatiques, pas de détection d'accords. Les changements de tempo ou modulations dans un morceau complexe ne sont pas suivis séparément.
- **Exporter** : mix WAV ou MP3 ; chaque piste séparée WAV. L'export inclut les réglages appliqués (le volume/mute/solo concerne le mix ; l'export individuel conserve la piste entière).
- **Bibliothèque** : stockage IndexedDB local au navigateur. Les utilisateurs du groupe ont chacun leur propre bibliothèque. Pour partager un morceau traité, exporter le mix ou les pistes et les transmettre séparément.

## Limites de cette première version

150 Mo par fichier audio et jusqu’à 1 Go pour une vidéo MP4/MOV dont la piste audio peut être extraite directement ; 8 minutes par morceau ; un morceau de plus de trois minutes peut saturer la mémoire d'un navigateur mobile, en particulier lors de la séparation six pistes. Commencer avec l'extrait intégré. Garder Safari ouvert, éviter les autres tâches lourdes. La compilation et le test réel des modèles sur iPhone restent à valider après publication ; il est possible que Safari ne puisse pas exécuter certains modèles. La séparation IA ne simule pas de pistes : en cas d'échec, l'application signale une erreur.

## Développement

```bash
npm ci
npm test
npm run build
python3 -m http.server 8080 --directory dist
```

Le build local ci-dessus contient le mode CPU ONNX. Pour compiler aussi WebGPU, voir le workflow `.github/workflows/deploy.yml` : il récupère et compile la révision épinglée de demucs-rs, puis transmet le répertoire généré avec `DEMUCS_WASM_DIR`. Tous les assets sont servis avec des chemins relatifs pour un site GitHub Pages dans un sous-répertoire. Le modèle de séparation est téléchargé à l'exécution, pas inclus dans le ZIP.

Sources et licences : `THIRD_PARTY.md`.
