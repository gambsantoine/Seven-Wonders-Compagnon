# 7 Wonders Companion

Compagnon web **non officiel** pour **7 Wonders, 2e édition (remaster 2020)**, de 3 à 7 joueurs, sans Babel.
Projet de fan, sans lien avec Repos Production ni Asmodee.

## Fonctionnalités

- **Règles** par extension : jeu de base, Leaders, Cities, Armada, Edifice. Un « mode débutant » développe chaque section.
- **Symboles** : dictionnaire illustré, classé par catégorie et recherchable. Un clic agrandit l'icône ; certaines cartes (ressource au choix) déplient leurs variantes.
- **Calcul** de fin de partie, étape par étape, dans l'ordre du bloc de score officiel.
  - Science : carrés plafonnés à 6 symboles identiques (1, 4, 9, 16, 25, 36) et 7 points par trio de symboles différents.
  - Les jokers sont placés au mieux : tous les placements sont testés et le détail est affiché (« Voir le calcul »).
  - Départage par les pièces ; Leaders, Cities, Armada et Edifice activables.
- **Rooms** en temps réel : chacun saisit ses scores sur son appareil.
  - Le créateur est le chef : il ajoute des joueurs à la main, en retire et pilote l'affichage.
  - Un joueur choisit un nom libre ou crée le sien (pseudo facultatif).
  - Boutons « copier le code » et « copier le lien » (`?salle=CODE`).
  - Une salle disparaît 4 heures après sa création.

## Lancer

```sh
node server.js          # puis http://127.0.0.1:3000
npm test                # 61 tests (node:test), sans réseau ni dépendance
npm run coverage        # couverture, échoue sous 80 % (lignes, branches, fonctions)
```

Node.js 18 ou plus. Aucune dépendance npm : rien à installer, rien à mettre à jour.

| Variable | Rôle |
|---|---|
| `PORT` | Port d'écoute (défaut 3000) |
| `HOST` | Adresse d'écoute (défaut 127.0.0.1 ; `0.0.0.0` pour les autres appareils) |
| `TRUST_PROXY=1` | À activer derrière un reverse proxy HTTPS, pour lire la vraie adresse du visiteur |
| `PUBLIC_URL` | URL publique sans `/` final (ex. `https://7w.exemple.fr`) : active `canonical`, `og:url`, `og:image` absolue et `sitemap.xml` |

La page fonctionne aussi seule (sans serveur) : ouvrez `public/index.html`. Les rooms demandent alors un stockage partagé et ne sont disponibles qu'avec le serveur.

## Sécurité : peu de surface

- Aucune donnée personnelle : un pseudo et des chiffres.
- Tout est en mémoire (rien n'est écrit sur disque) ; redémarrer efface les salles.
- Seuls les fichiers listés au démarrage dans `public/` sont servis (pas de lecture de chemin libre).
- Entrées validées, 7 joueurs et 300 salles maximum, limite de débit par adresse.
- CSP stricte : aucune ressource externe (les polices Google sont retirées au démarrage).
- Une clé secrète aléatoire par appareil : on n'écrit que sur son propre joueur, sauf le chef.

## Structure

```
server.js              serveur HTTP + API des salles
test/                  tests (API, SEO, calcul, client de salle, thème)
public/index.html      toute l'application (règles, symboles, calcul)
public/room-client.js  lien entre la page et le serveur
public/score.js        calcul des scores (fonctions pures, testées)
public/theme.js        thème clair / sombre
public/icons/          icônes
```

Dossiers facultatifs, absents de ce dépôt : `public/pdf/` (PDF officiels) et `public/icons/livret/` (pages du livret). Si `public/pdf/` existe, la page les propose en local ; sinon elle renvoie vers les pages officielles de l'éditeur.

## Droits

7 Wonders est une marque et une œuvre de Repos Production. Les icônes, symboles et illustrations proviennent des documents officiels de l'éditeur et restent sa propriété : ils sont ici à titre d'aide de jeu. Retirez-les ou demandez l'accord de l'éditeur avant tout usage public ou commercial. Le code est publié sous licence MIT (voir `LICENSE`).
