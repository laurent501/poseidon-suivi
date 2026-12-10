# Poséidon L&B · page de suivi

Page web qui montre au proche resté à terre la position du bateau pendant une sortie.

- L'appli Poséidon (téléphone du bateau) envoie la position **chiffrée** (AES-256-GCM) au relais gratuit ntfy.sh toutes les 5 minutes.
- Cette page la relit et la **déchiffre dans le navigateur** du proche, avec la clé contenue après le `#` du lien (le QR code). La clé n'est jamais envoyée à un serveur et n'est pas dans ce dépôt.
- Carte : Leaflet 1.9.4 (licence BSD-2, voir `LICENSE-leaflet.txt`), fonds © OpenStreetMap et © OpenSeaMap.

Ce dépôt ne contient aucun secret : sans le QR code, la page n'affiche rien.
