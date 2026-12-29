# Vérification v0.3

## Tests réels du build statique
Navigateur Chromium local en mode mobile (390 × 844), servi depuis un sous-répertoire /bandstudio-web/ correspondant à GitHub Pages :
- extrait de démonstration MP3 de 20 secondes : import, BPM et tonalité affichés, lecture et pause ;
- fichier MP3 de 11 minutes : durée entière détectée, analyse sur 40 secondes, BPM 120 et tonalité C majeur sur le signal de référence ;
- déplacement à 5 min 30 et réanalyse autour de ce passage ;
- MP4 et MOV de 11 minutes : import, analyse sur 40 secondes (120 BPM et C), lecture ;
- réglage de vitesse à 80 % ;
- transposition indépendante en temps réel : signal de contrôle 440 Hz, réglé à +3 demi-tons, vitesse 80 % ; maximum spectral mesuré 522,18 Hz (cible théorique 523,25 Hz), lecture à 0,8× ;
- retour aux réglages d'origine ;
- réouverture de la bibliothèque après rechargement : cinq fichiers présents ;
- aucune erreur JavaScript non gérée.

## Limites de validation
Safari iPhone réel n'est pas disponible dans cet environnement. Les performances sur le téléphone, les fichiers de très gros volume et la compatibilité des codecs particuliers doivent être vérifiés. Les MP4 fragmentés et certains formats atypiques peuvent être lisibles mais non analysables par extrait. La lecture native et l'analyse sont indépendantes : une erreur d'analyse ne doit pas empêcher la lecture.
