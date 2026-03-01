# Contribuer

Merci pour votre aide.

## Workflow

1. Fork + clone
2. Créer une branche depuis `main` (ou `next` pour les features en cours)
3. Faire un commit clair
4. Ouvrir une Pull Request vers `main`

## Convention de branches

- `feature/<nom>` — nouvelle fonctionnalité
- `feature/ui-<nom>` — amélioration graphique / interface
- `fix/<nom>` — correction de bug
- `chore/<nom>` — maintenance, dépendances, CI

### Branches actives

| Branche | Rôle |
|---|---|
| `main` | Version stable, correspond au tag `v2.1.0` |
| `copilot/work-on-graphical-aspects` | Travaux UI/graphiques en cours (v2.2) |

## Versionnage et tags

Le projet suit [Semantic Versioning](https://semver.org/) :

- `vMAJOR.MINOR.PATCH` — ex. `v2.1.0`
- Un tag Git est créé à chaque version stable (`git tag v2.1.0 && git push --tags`)
- Le CHANGELOG.md liste toutes les versions avec leurs modifications

## Qualité attendue

- Lint/tests passent localement
- CI verte
- Pas de secrets dans le code

## Commits

Style recommandé (Conventional Commits) :

- `feat: ...`
- `fix: ...`
- `docs: ...`
- `chore: ...`

## Pull Request

Merci d’expliquer :

- le problème
- la solution
- l’impact éventuel (UI/API/données)