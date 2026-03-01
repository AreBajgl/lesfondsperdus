# Les Fonds Perdus

Application de recherche et de consultation (Gallica / IIIF).

Les Fonds Perdus permet d’explorer et de vous perdre dans les fonds numérisés de Gallica (BnF).

Création : Jérémy Halkin.

## Statut du projet

- `main` : branche stable
- `next` : développement en cours (future version)

## Démarrage rapide

```bash
npm install
npm run dev
```

Le script `dev` lance le serveur local Python (`server.py`) avec proxy CORS.

## Scripts utiles

```bash
npm run build
npm run build:css
npm run watch:css
npm run serve
npm run test
```

## CI / sécurité

- Scan de secrets en CI (Gitleaks)
- Revue des dépendances sur Pull Request
- CodeQL activé quand la fonctionnalité Code Scanning est disponible

## Contribuer

Voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Sécurité

Voir [SECURITY.md](SECURITY.md).

## Licence

[MIT](LICENSE)