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
npm start               # = node server.ts, puis http://127.0.0.1:3000
npm test                # 84 tests (node:test)
npm run typecheck       # vérification TypeScript stricte (tsc, sans build)
npm run coverage        # couverture, échoue sous 80 % (lignes, branches, fonctions)
npm run check           # typecheck + coverage
```

Node.js 22.18 ou plus : le serveur est écrit en TypeScript et Node l'exécute directement (suppression des types), sans étape de build.
Aucune dépendance d'exécution ; `npm install` n'installe que `typescript` et `@types/node` pour la vérification des types.

| Variable | Rôle |
|---|---|
| `PORT` | Port d'écoute (défaut 3000) |
| `HOST` | Adresse d'écoute (défaut 127.0.0.1 ; `0.0.0.0` pour les autres appareils) |
| `TRUST_PROXY=1` | À activer derrière un reverse proxy HTTPS, pour lire la vraie adresse du visiteur |
| `PUBLIC_URL` | URL publique sans `/` final (ex. `https://7w.exemple.fr`) : active `canonical`, `og:url`, `og:image` absolue et `sitemap.xml` |

La page fonctionne aussi seule (sans serveur) : ouvrez `public/index.html`. Les rooms demandent alors un stockage partagé et ne sont disponibles qu'avec le serveur.

## Héberger sur Plesk (Phusion Passenger)

Dans la page **Node.js** du domaine :

| Réglage | Valeur |
|---|---|
| Version de Node.js | **22.18 ou plus** (exécution directe du TypeScript) |
| Racine du document | un dossier **vide** (ex. `www`), **pas** `public` |
| Fichier de démarrage de l'application | `passenger.cjs` |
| Variables d'environnement personnalisées | `TRUST_PROXY=1` et `PUBLIC_URL=https://votre-domaine` |

- Si la racine du document est `public`, nginx sert `index.html` lui-même, sans passer par le serveur : la page perd sa CSP et le client de salle n'est pas injecté (les rooms ne marchent plus).
- `passenger.cjs` charge `server.ts` ; Passenger intercepte `listen()`, donc `PORT` et `HOST` sont ignorés.
- Le dossier `public/` doit être déployé à côté de `server.ts` et `src/` (au minimum `index.html` et `room-client.js`), sinon le démarrage échoue (502).
- Sans `TRUST_PROXY=1`, tous les visiteurs ont l'adresse de nginx et partagent la limite de 600 requêtes par minute (erreurs 429).
- `npm install` est facultatif : il n'installe que les outils de vérification des types.
- Après chaque modification : **Redémarrer l'application**. En cas de 502, le message d'erreur du démarrage est dans les journaux de l'application.

## Sécurité : peu de surface

- Aucune donnée personnelle : un pseudo et des chiffres.
- Tout est en mémoire (rien n'est écrit sur disque) ; redémarrer efface les salles.
- Seuls les fichiers listés au démarrage dans `public/` sont servis (pas de lecture de chemin libre).
- Entrées validées, 7 joueurs et 300 salles maximum, limite de débit par adresse.
- CSP stricte : aucune ressource externe (les polices Google sont retirées au démarrage).
- Une clé secrète aléatoire par appareil : on n'écrit que sur son propre joueur, sauf le chef.

## Structure

```
server.ts              point d'entrée : lit la configuration et écoute
src/config.ts          variables d'environnement et limites (durée des salles, quotas)
src/app.ts             assemble le serveur HTTP (configuration injectée, testable)
src/api.ts             routes de l'API des salles
src/room-store.ts      règles métier des salles, sans HTTP
src/sanitize.ts        nettoyage des entrées
src/rate-limiter.ts    limite de débit par adresse
src/static-files.ts    fichiers servis, CSP, robots.txt, sitemap
src/http.ts            réponses et lecture du JSON
src/fields.ts          champs du calcul (identiques à public/score.js)
test/                  tests (API, salles, SEO, configuration, calcul, client de salle, thème)
public/index.html      toute l'application (règles, symboles, calcul)
public/room-client.js  lien entre la page et le serveur
public/score.js        calcul des scores (fonctions pures, testées)
public/theme.js        thème clair / sombre
public/img/            icônes et images (pas « icons/ » : adresse réservée par Apache sous Plesk)
```

Dossiers facultatifs, absents de ce dépôt : `public/pdf/` (PDF officiels) et `public/img/livret/` (pages du livret). Si `public/pdf/` existe, la page les propose en local ; sinon elle renvoie vers les pages officielles de l'éditeur.

## Droits

7 Wonders est une marque et une œuvre de Repos Production. Les icônes, symboles et illustrations proviennent des documents officiels de l'éditeur et restent sa propriété : ils sont ici à titre d'aide de jeu. Retirez-les ou demandez l'accord de l'éditeur avant tout usage public ou commercial. Le code est publié sous licence MIT (voir `LICENSE`).
