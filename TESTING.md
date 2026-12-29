# Vérification v0.4

- 17 tests Node : DSP, découpage MP3/WAV, remux MP4/MOV audio uniquement, détection MIME/extensions, priorité à la piste AAC en présence de plusieurs pistes, refus des vidéos non prises en charge, gestion de l'erreur null du décodeur et capture de secours simulée.
- Build statique réussi.
- Deux fichiers MP4 et MOV synthétiques de 11 minutes : extraction et sauvegarde locale de M4A ; FFprobe confirme une seule piste, AAC audio, durée 660 secondes, aucune piste vidéo.
- Extraction d'environ 40 secondes à 5 min 30, décodée par FFmpeg en PCM : analyse DSP de chaque extrait = 120 BPM et C majeur (valeurs du signal synthétique).
- Le navigateur Chromium local n'a pas démarré (binaire indisponible dans cet environnement). Le navigateur distant ne peut pas accéder au serveur de test. Le parcours UI complet, la lecture de secours dans Safari iOS et la transposition dans cette révision restent donc à tester sur l'iPhone. Le moteur de transposition v0.3 est conservé.
- Pour tester : importer une vidéo iPhone MP4/MOV, vérifier la durée et les deux métriques ; jouer, modifier vitesse et transposition, revenir dans la bibliothèque et rouvrir ; télécharger l'audio, vérifier extension M4A. Si le décodage automatique échoue, toucher « Analyser par lecture (20 s) » et rester sur la page. Fermer et rouvrir l'application pour vérifier la persistance.
