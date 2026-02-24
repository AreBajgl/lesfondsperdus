# Les Fonds Perdus — run & test

Petit projet frontend + mini-proxy Python pour interroger Gallica IIIF/SRU.

## Pré-requis

- Python 3.10+ (ou équivalent sur votre environnement)
- (optionnel) pip

## Lancer localement

1. Installer les dépendances (optionnel, utile pour exécuter les tests):

```bash
pip install -r requirements.txt
```

2. Démarrer le serveur local (écoute sur http://localhost:8000):

```bash
python server.py
```

3. Ouvrir dans votre navigateur: http://localhost:8000/

Le serveur sert les fichiers statiques (index.html, js, css) et propose un proxy CORS via l'endpoint `/proxy/<encoded-url>`.

## Langues de l'interface

- Un sélecteur de langue est disponible dans l'en-tête (`FR`, `EN`, `ES`).
- La traduction concerne uniquement l'interface utilisateur (boutons, labels, messages).
- Les résultats Gallica (titres, métadonnées issues des APIs) ne sont pas traduits.
- Le choix est mémorisé côté navigateur via `localStorage`.

## Déploiement Vercel

- `vercel.json` configure un rewrite `/proxy/:path* -> /api/proxy` pour continuer à utiliser la fonction serverless en production.
- Les routes incluent un `handle: filesystem` afin que les assets statiques (CSS, JS, manifest, etc.) soient servis directement avant le fallback SPA sur `index.html`. Sans cet ordre de priorité, le CSS n'est pas chargé en production.
- Le fallback SPA ne se déclenche que pour les requêtes qui acceptent du HTML **et** ne ciblent pas un chemin avec extension, ce qui évite de réécrire des assets (ex: `js/main.js?v=9`) en `text/html`.

## Tests

Un test d'intégration minimal a été ajouté dans `tests/test_server.py`. Il démarre un serveur upstream simulé et lance `server.py` en arrière-plan pour vérifier :

- que la racine `/` retourne la page HTML
- que `/proxy/<encoded-url>` relaie correctement la réponse upstream et ajoute le header CORS

Exécuter les tests :

```bash
pytest -q
```

---
Si vous voulez que je rajoute d'autres tests (ex: tests unitaires JS, tests E2E), dites-moi ce que vous souhaitez couvrir. ✅
