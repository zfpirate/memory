# Memory — prototype React / TypeScript

Application de Memory en français, avec un éditeur générique de paires, des publications versionnées et des sessions individuelles.

## Démarrage

Prérequis : Node.js 22.12 ou supérieur et npm.

```bash
npm install
npm run dev
```

Vérifications :

```bash
npm test
npm run build
```

## Fonctionnement des données

Le premier démarrage présente un brouillon vide et ne crée aucune publication automatiquement : l'administrateur construit le contenu puis publie explicitement le jeu.

L'application sépare les données en trois couches :

1. **Brouillon administrateur** : il est sauvegardé automatiquement et peut être modifié sans changer une publication existante.
2. **Publication** : chaque publication crée une nouvelle version figée du jeu. Une version publiée n'est jamais modifiée par les changements suivants du brouillon.
3. **Session joueur** : chaque onglet crée sa propre session, avec une copie des cartes publiées, un mélange, une progression, un chronomètre et un nombre de coups indépendants.

Un rafraîchissement restaure la session de l'onglet. Les deux cartes temporairement retournées lors d'une comparaison incorrecte sont refermées au rechargement pour éviter une partie bloquée.

## Types de cartes

Chaque paire contient exactement deux cartes configurables indépendamment :

- Image / Image
- Texte / Texte
- Image / Texte
- Personnalisé / Personnalisé

Une carte peut être une image (téléversement ou URL HTTP/HTTPS), du texte (titre et description), ou une combinaison image + texte. Les paires ont aussi un nom facultatif, une difficulté, une catégorie et une couleur. Elles peuvent être ajoutées, dupliquées, supprimées et réorganisées.

Les images téléversées sont converties en JPEG redimensionné pour limiter l'espace utilisé. Le navigateur doit toutefois disposer d'assez d'espace dans `localStorage` ; si la limite du navigateur est atteinte, l'enregistrement peut échouer.

## Publication, lien et QR code

Le lien joueur contient une copie de la configuration publiée, compressée lorsque le navigateur le permet. Il ouvre directement le jeu et crée une session indépendante. Le score est calculé ainsi : `max(0, 1000 × nombre de paires − 100 × coups − 10 × secondes)`.  L'administrateur peut ouvrir ce même lien dans un nouvel onglet sans partager son état d'administration.

Le QR code est généré par le service externe `api.qrserver.com`, qui reçoit l'URL complète et donc la configuration encodée (textes et images). N'utilise pas ce partage pour du contenu confidentiel. La configuration complète est encodée dans le lien ; les liens particulièrement longs (notamment avec plusieurs images téléversées) peuvent dépasser la capacité pratique d'un QR code et sont alors affichés sous forme de lien copiable uniquement. Pour un QR plus compact, privilégie les images hébergées à des URL accessibles publiquement.

## Limites du prototype localStorage

`localStorage` est propre à une origine et à un navigateur : il ne synchronise pas les appareils entre eux. La configuration voyage dans le lien partagé, ce qui permet à un autre téléphone de démarrer la bonne version du jeu, mais les scores et les progressions restent locaux à chaque appareil. Il n'existe pas de salle d'attente synchronisée, de liste de joueurs en direct ni de classement commun multi-appareils.

Pour ces fonctions, il faudra ajouter un backend avec une base de données, une authentification/autorisation et une synchronisation temps réel. Le prototype ne prétend pas simuler ces fonctions.

## Clés localStorage

| Clé | Contenu |
|---|---|
| `memory:admin-draft:v2` | Brouillon administrateur |
| `memory:published-games:v2` | Historique des publications et version lancée |
| `memory:player-sessions:index:v2` | Index des sessions locales |
| `memory:player-session:v2:<id>` | Progression d'une session individuelle |
| `memory:leaderboard:v2` | Classement local |
| `memory:preferences:v2` | Préférences générales |
| `memory-session-v1` | Ancienne clé lue lors de la migration |
| `memory-results-v1` | Ancienne clé de scores lue lors de la migration |

Les anciennes données `memory-session-v1` et `memory-results-v1` sont migrées vers le nouveau format au premier chargement. Les structures chargées sont contrôlées avant utilisation.

## Tests automatisés

Les tests couvrent les quatre modes de paire, le refus des cartes vides, la séparation entre publication et session, le mélange, l'encodage/décodage des liens, la migration des anciennes données, la restauration après rafraîchissement et l'indépendance de sessions dans plusieurs onglets.
