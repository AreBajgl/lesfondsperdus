# Les Fonds Perdus

Interface de recherche moderne pour explorer les collections numérisées de [Gallica](https://gallica.bnf.fr) (Bibliothèque nationale de France). Permet de rechercher et de visualiser des millions de documents historiques (livres, images, cartes, partitions, estampes, etc.).

## ✨ Fonctionnalités

- 🔍 **Recherche full-text** dans les collections Gallica via l'API SRU
- 🖼️ **Visualisation d'images** avec navigation multi-pages (IIIF Image API)
- 🎨 **Layout masonry** responsive pour l'affichage des résultats
- ♾️ **Infinite scroll** avec chargement progressif
- 🔖 **Deep linking** : partage d'URLs avec recherche, résultat et page préservés
- 💾 **Cache intelligent** (localStorage) pour optimiser les performances
- 🎯 **Filtres** par type de document et tri par pertinence/date
- 📱 **Responsive** : fonctionne sur mobile, tablette et desktop
- ⚡ **Lazy loading** des manifests IIIF pour des temps de réponse rapides

## 🏗️ Architecture

### Frontend
- **Vanilla JavaScript** (ES6 modules)
- **Tailwind CSS** pour le styling
- Architecture modulaire :
  - `api.js` : Communication avec les APIs Gallica (SRU, IIIF)
  - `ui.js` : Rendu de l'interface et affichage des résultats
  - `state.js` : Gestion de l'état global de l'application
  - `cache.js` : Gestion du cache localStorage
  - `urlState.js` : Synchronisation de l'état avec l'URL
  - `utils.js` : Fonctions utilitaires et stratégie de fetch avec fallback

### Backend / Proxy CORS

Gallica ne supportant pas CORS, l'application utilise des proxies selon l'environnement :

- **Développement** : Serveur Python local (`server.py`) avec proxy sur `/proxy/<encoded-url>`
- **Production** : Fonction serverless Vercel (`api/proxy.js`) accessible via `/api/proxy?url=<url>`

Le module `utils.js` implémente une stratégie de fallback automatique entre les différents proxies.

## 🚀 Installation et démarrage

### Prérequis

- Python 3.10+ (pour le serveur de développement)
- Node.js 16+ (optionnel, pour la compilation Tailwind CSS)

### Développement local

1. **Cloner le dépôt**
```bash
git clone <repository-url>
cd gallisearch
```

2. **Installer les dépendances Python** (pour les tests)
```bash
pip install -r requirements.txt
```

3. **(Optionnel) Compiler le CSS personnalisé**
```bash
npm install
npm run build:css
# ou en mode watch :
npm run watch:css
```

4. **Démarrer le serveur de développement**
```bash
python server.py
```

5. **Ouvrir dans le navigateur**
```
http://localhost:8000
```

Le serveur sert les fichiers statiques et expose un proxy CORS sur `/proxy/<encoded-url>`.

## 🧪 Tests

Des tests d'intégration vérifient le bon fonctionnement du serveur proxy et du serveur de fichiers statiques.

```bash
# Exécuter les tests
pytest -q

# Avec détails
pytest -v
```

Les tests dans `tests/test_server.py` vérifient :
- Le service de fichiers statiques (`/`)
- Le fonctionnement du proxy CORS (`/proxy/<url>`)
- L'ajout des headers CORS appropriés

## 📦 Déploiement

### Vercel (recommandé)

Le projet est configuré pour un déploiement sur Vercel avec `vercel.json` :

1. **Connecter votre dépôt à Vercel**
2. **Déployer** : Vercel détecte automatiquement la configuration
   - Les fichiers statiques sont servis directement
   - La fonction serverless `api/proxy.js` gère le proxy CORS
   - Le routing SPA préserve les URLs avec paramètres

Configuration du routing (`vercel.json`) :
- `/proxy/*` → redirige vers `/api/proxy` (fonction serverless)
- Fichiers statiques servis en priorité (`handle: filesystem`)
- Fallback SPA sur `index.html` pour les URLs sans extension

### Autre hébergement

Pour déployer sur un autre service :
- Servir les fichiers statiques à la racine
- Implémenter un proxy CORS équivalent à `api/proxy.js`
- Ou utiliser un proxy CORS externe (voir `utils.js` pour la stratégie de fallback)

## 🗂️ Structure du projet

```
gallisearch/
├── index.html              # Page principale
├── server.py              # Serveur de développement Python avec proxy CORS
├── vercel.json            # Configuration de déploiement Vercel
├── package.json           # Dépendances npm (Tailwind CSS)
├── tailwind.config.js     # Configuration Tailwind
├── requirements.txt       # Dépendances Python (tests)
│
├── api/
│   └── proxy.js           # Fonction serverless Vercel pour le proxy CORS
│
├── js/
│   ├── main.js            # Point d'entrée JavaScript
│   └── modules/
│       ├── api.js         # Communication avec les APIs Gallica
│       ├── ui.js          # Rendu de l'interface utilisateur
│       ├── state.js       # Gestion de l'état global
│       ├── cache.js       # Gestion du cache localStorage
│       ├── urlState.js    # Synchronisation état ↔ URL
│       ├── utils.js       # Utilitaires et fetch avec fallback
│       └── loadingMessages.js  # Messages ludiques pendant le chargement
│
├── css/
│   ├── style.css          # Styles personnalisés
│   └── tailwind-compiled.css  # Tailwind CSS compilé
│
├── assets/                # Images, favicons, etc.
│
└── tests/
    └── test_server.py     # Tests d'intégration
```

## 🔧 APIs utilisées

### Gallica SRU (Search/Retrieve via URL)
- **Endpoint** : `https://gallica.bnf.fr/SRU`
- **Usage** : Recherche full-text dans les métadonnées
- **Format** : XML
- **Documentation** : [Gallica SRU](https://api.bnf.fr/fr/api-gallica-de-recherche)

### IIIF Presentation API
- **Endpoint** : `https://gallica.bnf.fr/iiif/<ark>/manifest.json`
- **Usage** : Récupération des métadonnées structurées et des URLs d'images
- **Format** : JSON (IIIF v2)
- **Documentation** : [IIIF Presentation API](https://iiif.io/api/presentation/)

### IIIF Image API
- **Endpoint** : `https://gallica.bnf.fr/iiif/<ark>/<page>/full/<width>,/0/native.jpg`
- **Usage** : Récupération d'images en différentes résolutions
- **Documentation** : [IIIF Image API](https://iiif.io/api/image/)

## 🛠️ Technologies

- **Frontend** : HTML5, CSS3, JavaScript ES6+
- **Styling** : Tailwind CSS, Font Awesome
- **Fonts** : Inter, Playfair Display (Google Fonts)
- **Backend Dev** : Python 3, http.server
- **Backend Prod** : Vercel Serverless Functions (Node.js)
- **Tests** : pytest, requests
- **APIs** : Gallica SRU, IIIF (Presentation & Image)

## 📝 Licence

Ce projet est un outil de visualisation utilisant les APIs publiques de Gallica (BnF). Les contenus affichés appartiennent à la Bibliothèque nationale de France.

## 🤝 Contribution

Les contributions sont les bienvenues ! Pour proposer des améliorations :

1. Forker le projet
2. Créer une branche (`git checkout -b feature/amelioration`)
3. Commiter les changements (`git commit -m 'Ajout fonctionnalité'`)
4. Pousser vers la branche (`git push origin feature/amelioration`)
5. Ouvrir une Pull Request

## 🔗 Liens utiles

- [Gallica - Bibliothèque nationale de France](https://gallica.bnf.fr)
- [API Gallica - Documentation](https://api.bnf.fr/fr/api-gallica-de-recherche)
- [IIIF - International Image Interoperability Framework](https://iiif.io)
- [Vercel Documentation](https://vercel.com/docs)
