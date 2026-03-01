/**
 * Module pour gérer l'état de l'application via les URL parameters.
 * Permet de partager des URLs avec recherche + résultat + page préservés.
 */

/**
 * Extrait les paramètres de l'URL actuelle.
 * @returns {Object} { search, resultIndex, page }
 */
export function getURLState() {
    const params = new URLSearchParams(window.location.search);
    return {
        search: params.get('search') || '',
        resultIndex: params.has('result') ? parseInt(params.get('result'), 10) : 0,
        page: params.has('page') ? parseInt(params.get('page'), 10) : 1,
    };
}

/**
 * Met à jour l'URL sans recharger la page.
 * @param {Object} state - { search, resultIndex, page }
 * @param {boolean} replace - Si true, utilise replaceState au lieu de pushState
 */
export function updateURL(state, replace = false) {
    const params = new URLSearchParams();
    const currentParams = new URLSearchParams(window.location.search);
    const lang = currentParams.get('lang');

    if (lang) {
        params.set('lang', lang);
    }

    if (state.search) {
        params.set('search', state.search);
    }
    if (state.resultIndex > 0) {
        params.set('result', String(state.resultIndex));
    }
    if (state.page > 1) {
        params.set('page', String(state.page));
    }

    const url = params.toString() ? `?${params.toString()}` : window.location.pathname;
    const method = replace ? 'replaceState' : 'pushState';
    window.history[method]({ search: state.search, resultIndex: state.resultIndex, page: state.page }, '', url);
}

/**
 * Initialise le listener pour gérer les événements back/forward du navigateur.
 * @param {Function} callback - Fonction à appeler quand l'URL change (via back/forward)
 */
export function setupHistoryListener(callback) {
    window.addEventListener('popstate', (event) => {
        if (event.state) {
            callback(event.state);
        } else {
            // Fallback: parse l'URL si pas d'état dans event
            const state = getURLState();
            callback(state);
        }
    });
}
