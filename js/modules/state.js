/**
 * Configuration de la pagination.
 * @constant {number}
 */
export const RECORDS_PER_PAGE = 15;

/**
 * Seuil avant de déclencher le chargement de la page suivante (infinite scroll).
 * @constant {number}
 */
export const PRELOAD_THRESHOLD = 3;

/**
 * État global de l'application.
 * @type {Object}
 * @property {string} query - La requête de recherche actuelle.
 * @property {number} nextRecord - L'index du prochain enregistrement à charger (pour SRU).
 * @property {boolean} isLoading - Indique si un chargement est en cours.
 * @property {boolean} hasMore - Indique s'il reste des résultats à charger.
 * @property {Array} items - Liste stockée de tous les items chargés (enrichis par IIIF).
 * @property {number} currentIndex - Index de l'item actuellement ouvert dans la modale.
 * @property {number} currentPage - Page actuelle de l'item dans la modale (pour les documents multipages).
 * @property {Object|null} activeItem - L'item actuellement affiché dans la modale (pour le deep linking).
 */
export const state = {
    query: "",
    nextRecord: 1,
    isLoading: false,
    hasMore: true,
    items: [],
    currentIndex: 0,
    currentPage: 1,
    activeItem: null
};
