# Vérification v0.1

Validé dans un navigateur Chromium local, au format mobile 390 × 844 :
- import de l'extrait MP3 intégré, calcul du BPM et de la tonalité ;
- lecture et pause ;
- application de 80 % de vitesse et +2 demi-tons ;
- export WAV ;
- enregistrement dans IndexedDB, rechargement du site, réouverture du morceau ;
- import d'un MP4 de test généré à partir de l'extrait intégré ;
- export MP3 avec FFmpeg.wasm ;
- aucune erreur JavaScript non gérée pendant ce parcours.

Tests Node automatisés : six tests (transposition, tempo, synchro, silence et BPM).
Le build statique CPU a été construit avec succès. La compilation Rust WebGPU sera effectuée par GitHub Actions. Aucun test de séparation IA complète avec les poids Demucs, ni test réel sur Safari iPhone, n'a été exécuté dans cet environnement. Les modèles et leur exécution restent à valider en conditions réelles.
