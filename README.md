# Temple anime — prototype avec lecteur intégré

Application web en français qui regroupe une interface de découverte anime/manga, un catalogue maison et des lecteurs intégrés pour les médias que l'administrateur a le droit de diffuser.

## Fonctionnalités
- Quatre histoires originales de démonstration : deux épisodes en animatique textuel et deux chapitres de webtoon stylisés.
- Catalogue de découverte via l'API publique AniList (fiches et métadonnées uniquement).
- Aucun lien sortant vers des plateformes de streaming dans les cartes du catalogue de découverte.
- Catalogue maison de test : ajoute une vidéo via une URL directe MP4/WebM ou un webtoon via des URL d'images.
- Lecteur vidéo intégré et lecteur de pages intégré.
- Export JSON du catalogue maison.
- Import local de vidéos, images et PDF via IndexedDB, selon les capacités du navigateur.
- Interface mobile et base de PWA.

## Limites à connaître
Le catalogue maison est enregistré dans `localStorage` sur le navigateur courant. Il s'agit d'un prototype local, pas d'un catalogue partagé entre tous les visiteurs. Pour une vraie publication, il faudra un hébergement, un serveur ou une base de données commune, le stockage des fichiers et une interface d'administration sécurisée. Les URL médias doivent pointer vers des fichiers directs compatibles et autorisés ; une URL de page de plateforme ne fonctionne pas comme source vidéo directe. Les fiches AniList n'incluent pas les fichiers d'épisodes ou de chapitres. Aucun paiement Premium n'est activé.

## Démarrage
Ouvre `index.html` dans un navigateur moderne pour explorer l'interface. Pour les fonctionnalités PWA et les requêtes API, préfère un serveur local ou un hébergement HTTPS.

Consulte `DEMARRAGE_RAPIDE.txt` et `DEPLOIEMENT_CLOUDFLARE_PAGES.txt` pour les instructions en français.
