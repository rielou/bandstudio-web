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

## v0.2 — correctifs

- Site public v0.1 : modèle Demucs WebGPU téléchargé entièrement, puis arrêt du moteur. Modèle CPU ONNX : séparation terminée sur l'extrait de démonstration ; quatre pistes présentes dans le mixeur.
- Démultiplexage MP4 et MOV AAC : comparaison des empreintes MD5 du PCM décodé avant/après, identiques ; aucun flux vidéo dans le fichier extrait.
- Parcours Chromium mobile local v0.2 : import MP3/MP4, lecture native de l'original, tempo/transposition, export WAV et MP3, réouverture depuis la bibliothèque.
- Le build statique et les tests automatisés sont vérifiés. Safari iPhone réel n'est pas disponible ici. Le moteur ONNX GPU expérimental et le moteur Demucs GPU ne sont pas validés ; la séparation CPU complète a été observée sur la version publique précédente, avec le même modèle ONNX.
