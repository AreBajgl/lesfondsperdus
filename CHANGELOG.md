# Changelog

## 2.1.2 - 2026-03-01

- Fix #7 : Modale mobile – l'image n'avait pas assez d'espace vertical. Ajout d'un `min-height: 40vh` sur le conteneur d'image et réduction du panneau de métadonnées à `max-height: 30vh` (était 40vh) avec `flex-shrink: 0` pour garantir une proportion lisible.
- Fix #5 : Badge multipage des vignettes – l'icône SVG était invisible sur les images claires. Ajout d'un `filter: drop-shadow` sur `.page-multipage-icon` pour assurer sa visibilité quel que soit le fond.

## 2.1 - 2026-02-25

- Passage en mode anti-429 strict : plus de préchargement des manifests en grille, chargement des manifests à l’ouverture de la modale, cooldown global renforcé après limitation API.
- Détection multipage recentrée sur les métadonnées SRU (`dc:format`) et ajustements visuels du picto multipage (plus grand, sans cadre foncé).
- Ajout d’un système de notifications en surimpression (pile à droite, auto-disparition, fermeture manuelle) pour informer des erreurs réseau et limitations temporaires.
- Cache proxy manifest renforcé (TTL allongé + fenêtre stale) côté serveur local et fonction proxy déployée.
- Refonte UI de la modale : boutons harmonisés, nouvel ordre des actions, bouton copie renommé `ARK`, bouton téléchargement textuel, et barre d’actions réorganisée gauche/droite.
- Ajustements de design globaux : suppression des arrondis, typographies sans serif pour le titre de fiche et les libellés de métadonnées.
- Évolutions favoris : intitulé “Images sauvegardées”, message vide centré, suppression de l’icône étoile dans l’en-tête des favoris, labels/actions localisés.
- Internationalisation enrichie (FR/EN/ES) : nouvelles clés modale/favoris/notifications, ajout de mentions GitHub dans l’accueil, extension des messages de chargement.

## 2.0 - 2026-02-24

- Ajout de la recherche par sujet (sujet:/subject:) et amélioration du parsing d'intentions.
- Ajout d'un système de favoris avec modal, boutons sur la grille et stockage persistant.
- Ajout d'un bouton de recherche aléatoire avec une liste de thèmes élargie.
- Ajout de la navigation clavier dans le modal (résultats et pages).
- Amélioration des métadonnées : affichage des sujets, états vide/chargement, sujets en pastilles.
- Amélioration des badges de nombre de pages via un préchargement léger.
- Mise à jour de la mise en page et du contenu d'accueil (colonnes, astuces, ajustements d'espacement).
- Ajustements de styles pour les favoris, les boutons et la mise en page.

