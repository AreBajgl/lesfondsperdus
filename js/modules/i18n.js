const STORAGE_KEY = 'lesfondsperdus.ui.lang';
const DEFAULT_LANGUAGE = 'fr';
const SUPPORTED_LANGUAGES = ['fr', 'en', 'es'];

const listeners = new Set();
let currentLanguage = DEFAULT_LANGUAGE;

const messages = {
    fr: {
        'lang.label': 'Langue',
        'lang.choose': 'Choisir la langue',
        'brand.name': 'Les Fonds Perdus',
        'search.placeholder': 'Rechercher dans les collections...',
        'search.button': 'Rechercher',
        'advanced.toggle': 'Recherche avancée',
        'advanced.title.placeholder': 'Titre',
        'advanced.author.placeholder': 'Auteur',
        'advanced.subject.placeholder': 'Sujet',
        'advanced.year.placeholder': 'Année',
        'advanced.type.aria': 'Type de document',
        'advanced.type.any': 'Type : tous',
        'advanced.type.photo': 'Photographie',
        'advanced.type.map': 'Carte',
        'advanced.type.poster': 'Affiche',
        'advanced.type.print': 'Estampe',
        'advanced.type.manuscript': 'Manuscrit',
        'advanced.type.newspaper': 'Journal',
        'results.zero': '0 résultats',
        'results.loadedTotal': '{loaded} / {total} résultats',
        'results.loadedOnly': '{loaded} résultats',
        'hero.title': 'Les Fonds Perdus permet d’explorer et de vous perdre dans les fonds numérisés de Gallica (BnF).',
        'welcome.intro': 'Découvrez <a href="https://gallica.bnf.fr" target="_blank" rel="noopener noreferrer">Gallica <i class="fas fa-arrow-up-right-from-square external-link-icon" aria-hidden="true"></i></a> autrement en vous perdant dans ses fonds.',
        'welcome.tips.title': 'Astuces',
        'welcome.tips.keyboard': 'Clavier : ←/→ pour les résultats, ↑/↓ pour les pages.',
        'welcome.tips.syntax': 'Recherche explicite : type:, date:, auteur:, titre:, sujet:.',
        'welcome.tips.random': 'Essayez “Au hasard” pour explorer sans idée précise.',
        'about.title': 'À propos du projet',
        'about.body': 'Les Fonds Perdus s’appuie sur les API de la BnF (Bibliothèque nationale de France) pour interroger et afficher les ressources numérisées de Gallica.',
        'about.creator': 'Création',
        'about.github': 'Code source et suivi sur <a href="https://github.com/nanodegauss/lesfondsperdus" target="_blank" rel="noopener noreferrer">GitHub</a>.',
        'loadMore.cta': 'Charger plus',
        'loadMore.loading': 'Chargement…',
        'loadMore.end': 'Fin des résultats',
        'loader.initial': 'Chargement de la suite...',
        'modal.close': 'Fermer',
        'modal.prevResult': 'Résultat précédent',
        'modal.prevResultTitle': 'Résultat précédent (←)',
        'modal.nextResult': 'Résultat suivant',
        'modal.nextResultTitle': 'Résultat suivant (→)',
        'modal.viewOnGallica': 'Voir la notice Gallica',
        'modal.gallica': 'Voir la notice Gallica',
        'modal.copyArk': 'Citer / ARK',
        'modal.ark': 'Citer / ARK',
        'modal.copy': 'Copier',
        'modal.downloadHd': 'Télécharger en HD',
        'modal.download': 'Télécharger',
        'modal.hd': 'HD',
        'modal.prevPage': 'Page précédente',
        'modal.nextPage': 'Page suivante',
        'modal.defaultTitle': 'Document',
        'modal.documentWithArk': 'Document {arkId}',
        'meta.author': 'Auteur',
        'meta.date': 'Date',
        'meta.type': 'Type',
        'meta.subject': 'Sujet',
        'meta.dewey': 'Classification Dewey',
        'meta.source': 'Source',
        'meta.cote': 'Cote',
        'meta.sourceDefault': 'Bibliothèque nationale de France',
        'meta.coteDefault': 'Non spécifié',
        'meta.reloading': 'Rechargement…',
        'meta.reloadRetry': 'Échec, réessayer',
        'meta.reloadCard': 'Recharger la fiche',
        'meta.searchValue': 'Rechercher {value}',
        'common.loading': 'Chargement',
        'common.loadingEllipsis': 'Chargement…',
        'common.unavailableTemporary': 'Indisponible (limite temporaire)',
        'common.unknown': 'Inconnu',
        'errors.noResults': 'Aucun résultat trouvé.',
        'errors.searchFailed': 'Une erreur est survenue lors de la recherche. Vérifiez la console.',
        'errors.restoreFailed': 'Erreur lors de la restauration de la recherche.',
        'errors.copyArkFailed': 'Impossible de copier l\'ARK',
        'notifications.dismiss': 'Fermer la notification',
        'notifications.rateLimit': 'API temporairement limitée (429). Nouvel essai possible dans ~{seconds}s.',
        'notifications.searchFailed': 'Recherche impossible pour le moment.',
        'notifications.loadMoreFailed': 'Chargement supplémentaire impossible pour le moment.',
        'notifications.restoreFailed': 'Restauration de recherche impossible pour le moment.',
        'notifications.modalLoadFailed': 'Impossible de charger cette fiche maintenant.',
        'notifications.reloadFailed': 'Rechargement de fiche impossible pour le moment.',
        'notifications.modalRetryScheduled': 'Nouvel essai automatique planifié dans quelques minutes.',
        'actions.copied': 'Copié !',
        'actions.randomSearch': 'Au hasard',
        'actions.favorites': 'Favoris',
        'actions.save': 'Sauvegarder',
        'actions.removeShort': 'Retirer',
        'actions.addToFavorites': 'Ajouter aux favoris',
        'actions.removeFromFavorites': 'Retirer des favoris',
        'favorites.title': 'Mes favoris',
        'favorites.savedTitle': 'Images sauvegardées',
        'favorites.empty': 'Aucune image sauvegardée pour le moment.',
        'favorites.untitled': 'Sans titre',
        'favorites.viewOnGallica': 'Voir la notice Gallica',
        'favorites.downloadHd': 'Télécharger en HD',
        'favorites.remove': 'Retirer des favoris',
        'gallery.imageUnavailable': 'Image indisponible',
        'loading.messages': [
            'Fouille dans les archives Gallica...',
            'Les moines copistes travaillent dur...',
            'Chargement du temps passe-t-il plus vite en lisant?',
            'Patience, c\'est une vertu gallicienne...',
            'Trions les milliers de documents...',
            'Magie des algorithmes en cours...',
            'Qu\'est-ce qu\'on attend? Un bon livre!',
            'La BnF vérifie ses étagères...',
            'Synchronisation des mondes numériques...',
            'Les pixels se rangent en silence...',
            'Les journalistes anciens reportent leurs trouvailles...',
            'Les illustrateurs virtuels finalisent les détails...',
            'Voyages dans le temps numérique...',
            'Déverrouillage des trésors cachés...',
            'Électrisant, n\'est-ce pas?',
            'Traversée du monde en quelques secondes...',
            'Les libraires numériques font l\'inventaire...',
            'Un spectacle de données se prépare...',
            'Décollage imminent...',
            'On vise juste...',
            'Les archivistes numérisent à toute allure...',
            'On dépoussière les rayonnages du XIXe siècle...',
            'Des gravures arrivent dans quelques instants...',
            'On accorde les moteurs de recherche...',
            'Les métadonnées reprennent leur souffle...',
            'On aligne les notices une à une...',
            'Encore un feuillet et c\'est prêt...',
            'Les collections secrètes s\'ouvrent doucement...',
            'Le carrousel des images prend son élan...',
            'Cap sur la prochaine trouvaille...'
        ]
    },
    en: {
        'lang.label': 'Language',
        'lang.choose': 'Choose language',
        'brand.name': 'Les Fonds Perdus',
        'search.placeholder': 'Search in collections...',
        'search.button': 'Search',
        'advanced.toggle': 'Advanced search',
        'advanced.title.placeholder': 'Title',
        'advanced.author.placeholder': 'Author',
        'advanced.subject.placeholder': 'Subject',
        'advanced.year.placeholder': 'Year',
        'advanced.type.aria': 'Document type',
        'advanced.type.any': 'Type: all',
        'advanced.type.photo': 'Photograph',
        'advanced.type.map': 'Map',
        'advanced.type.poster': 'Poster',
        'advanced.type.print': 'Print',
        'advanced.type.manuscript': 'Manuscript',
        'advanced.type.newspaper': 'Newspaper',
        'results.zero': '0 results',
        'results.loadedTotal': '{loaded} / {total} results',
        'results.loadedOnly': '{loaded} results',
        'hero.title': 'Les Fonds Perdus lets you explore and get lost in the digitized collections of Gallica (BnF).',
        'welcome.intro': 'Discover <a href="https://gallica.bnf.fr" target="_blank" rel="noopener noreferrer">Gallica <i class="fas fa-arrow-up-right-from-square external-link-icon" aria-hidden="true"></i></a> differently by getting lost in its collections.',
        'welcome.tips.title': 'Tips',
        'welcome.tips.keyboard': 'Keyboard: ←/→ for results, ↑/↓ for pages.',
        'welcome.tips.syntax': 'Explicit search: type:, date:, author:, title:, subject:.',
        'welcome.tips.random': 'Try “Random” to explore without a specific idea.',
        'about.title': 'About this project',
        'about.body': 'Les Fonds Perdus relies on the BnF APIs (Bibliothèque nationale de France) to query and display digitized Gallica resources.',
        'about.creator': 'Created by',
        'about.github': 'Source code and updates on <a href="https://github.com/nanodegauss/lesfondsperdus" target="_blank" rel="noopener noreferrer">GitHub</a>.',
        'loadMore.cta': 'Load more',
        'loadMore.loading': 'Loading…',
        'loadMore.end': 'End of results',
        'loader.initial': 'Loading more results...',
        'modal.close': 'Close',
        'modal.prevResult': 'Previous result',
        'modal.prevResultTitle': 'Previous result (←)',
        'modal.nextResult': 'Next result',
        'modal.nextResultTitle': 'Next result (→)',
        'modal.viewOnGallica': 'View Gallica record',
        'modal.gallica': 'View Gallica record',
        'modal.copyArk': 'Cite / ARK',
        'modal.ark': 'Cite / ARK',
        'modal.copy': 'Copy',
        'modal.downloadHd': 'Download HD',
        'modal.download': 'Download',
        'modal.hd': 'HD',
        'modal.prevPage': 'Previous page',
        'modal.nextPage': 'Next page',
        'modal.defaultTitle': 'Document',
        'modal.documentWithArk': 'Document {arkId}',
        'meta.author': 'Author',
        'meta.date': 'Date',
        'meta.type': 'Type',
        'meta.subject': 'Subject',
        'meta.dewey': 'Dewey Classification',
        'meta.source': 'Source',
        'meta.cote': 'Shelfmark',
        'meta.sourceDefault': 'Bibliothèque nationale de France',
        'meta.coteDefault': 'Not specified',
        'meta.reloading': 'Reloading…',
        'meta.reloadRetry': 'Failed, retry',
        'meta.reloadCard': 'Reload metadata',
        'meta.searchValue': 'Search {value}',
        'common.loading': 'Loading',
        'common.loadingEllipsis': 'Loading…',
        'common.unavailableTemporary': 'Unavailable (temporary limit)',
        'common.unknown': 'Unknown',
        'errors.noResults': 'No results found.',
        'errors.searchFailed': 'An error occurred while searching. Check the console.',
        'errors.restoreFailed': 'Error while restoring search state.',
        'errors.copyArkFailed': 'Unable to copy ARK',
        'notifications.dismiss': 'Dismiss notification',
        'notifications.rateLimit': 'API is temporarily rate-limited (429). Retry available in ~{seconds}s.',
        'notifications.searchFailed': 'Search is temporarily unavailable.',
        'notifications.loadMoreFailed': 'Unable to load more results right now.',
        'notifications.restoreFailed': 'Unable to restore search right now.',
        'notifications.modalLoadFailed': 'Unable to load this record right now.',
        'notifications.reloadFailed': 'Unable to reload record right now.',
        'notifications.modalRetryScheduled': 'Automatic retry scheduled in a few minutes.',
        'actions.copied': 'Copied!',
        'actions.randomSearch': 'Random',
        'actions.favorites': 'Favorites',
        'actions.save': 'Save',
        'actions.removeShort': 'Remove',
        'actions.addToFavorites': 'Add to favorites',
        'actions.removeFromFavorites': 'Remove from favorites',
        'favorites.title': 'My favorites',
        'favorites.savedTitle': 'Saved images',
        'favorites.empty': 'No saved images yet.',
        'favorites.untitled': 'Untitled',
        'favorites.viewOnGallica': 'View Gallica record',
        'favorites.downloadHd': 'Download HD',
        'favorites.remove': 'Remove from favorites',
        'gallery.imageUnavailable': 'Image unavailable',
        'loading.messages': [
            'Searching Gallica archives...',
            'Monks are copying manuscripts at full speed...',
            'Does time pass faster while reading?',
            'Patience is a bibliophile virtue...',
            'Sorting thousands of documents...',
            'Algorithmic magic in progress...',
            'BnF shelves are being checked...',
            'Synchronizing digital worlds...',
            'Pixels are lining up quietly...',
            'Almost there...',
            'Archivists are scanning at full speed...',
            'Dusting off the 19th-century stacks...',
            'New engravings are on their way...',
            'Tuning the discovery engine...',
            'Metadata is catching its breath...',
            'Aligning records one by one...',
            'One more folio and we are ready...',
            'Hidden collections are opening softly...',
            'The image carousel is gaining momentum...',
            'Setting course for the next discovery...'
        ]
    },
    es: {
        'lang.label': 'Idioma',
        'lang.choose': 'Elegir idioma',
        'brand.name': 'Les Fonds Perdus',
        'search.placeholder': 'Buscar en las colecciones...',
        'search.button': 'Buscar',
        'advanced.toggle': 'Búsqueda avanzada',
        'advanced.title.placeholder': 'Título',
        'advanced.author.placeholder': 'Autor',
        'advanced.subject.placeholder': 'Tema',
        'advanced.year.placeholder': 'Año',
        'advanced.type.aria': 'Tipo de documento',
        'advanced.type.any': 'Tipo: todos',
        'advanced.type.photo': 'Fotografía',
        'advanced.type.map': 'Mapa',
        'advanced.type.poster': 'Cartel',
        'advanced.type.print': 'Estampa',
        'advanced.type.manuscript': 'Manuscrito',
        'advanced.type.newspaper': 'Periódico',
        'results.zero': '0 resultados',
        'results.loadedTotal': '{loaded} / {total} resultados',
        'results.loadedOnly': '{loaded} resultados',
        'hero.title': 'Les Fonds Perdus permite explorar y perderse en los fondos digitalizados de Gallica (BnF).',
        'welcome.intro': 'Descubre <a href="https://gallica.bnf.fr" target="_blank" rel="noopener noreferrer">Gallica <i class="fas fa-arrow-up-right-from-square external-link-icon" aria-hidden="true"></i></a> de otra forma perdiéndote en sus fondos.',
        'welcome.tips.title': 'Consejos',
        'welcome.tips.keyboard': 'Teclado: ←/→ para resultados, ↑/↓ para páginas.',
        'welcome.tips.syntax': 'Búsqueda explícita: type:, date:, auteur:, titre:, sujet:.',
        'welcome.tips.random': 'Prueba “Al azar” para explorar sin una idea precisa.',
        'about.title': 'Sobre el proyecto',
        'about.body': 'Les Fonds Perdus se apoya en las API de la BnF (Bibliothèque nationale de France) para consultar y mostrar los recursos digitalizados de Gallica.',
        'about.creator': 'Creación',
        'about.github': 'Código fuente y novedades en <a href="https://github.com/nanodegauss/lesfondsperdus" target="_blank" rel="noopener noreferrer">GitHub</a>.',
        'loadMore.cta': 'Cargar más',
        'loadMore.loading': 'Cargando…',
        'loadMore.end': 'Fin de resultados',
        'loader.initial': 'Cargando más resultados...',
        'modal.close': 'Cerrar',
        'modal.prevResult': 'Resultado anterior',
        'modal.prevResultTitle': 'Resultado anterior (←)',
        'modal.nextResult': 'Resultado siguiente',
        'modal.nextResultTitle': 'Resultado siguiente (→)',
        'modal.viewOnGallica': 'Ver la ficha de Gallica',
        'modal.gallica': 'Ver la ficha de Gallica',
        'modal.copyArk': 'Citar / ARK',
        'modal.ark': 'Citar / ARK',
        'modal.copy': 'Copiar',
        'modal.downloadHd': 'Descargar HD',
        'modal.download': 'Descargar',
        'modal.hd': 'HD',
        'modal.prevPage': 'Página anterior',
        'modal.nextPage': 'Página siguiente',
        'modal.defaultTitle': 'Documento',
        'modal.documentWithArk': 'Documento {arkId}',
        'meta.author': 'Autor',
        'meta.date': 'Fecha',
        'meta.type': 'Tipo',
        'meta.subject': 'Tema',
        'meta.dewey': 'Clasificación Dewey',
        'meta.source': 'Fuente',
        'meta.cote': 'Signatura',
        'meta.sourceDefault': 'Bibliothèque nationale de France',
        'meta.coteDefault': 'No especificado',
        'meta.reloading': 'Recargando…',
        'meta.reloadRetry': 'Error, reintentar',
        'meta.reloadCard': 'Recargar ficha',
        'meta.searchValue': 'Buscar {value}',
        'common.loading': 'Cargando',
        'common.loadingEllipsis': 'Cargando…',
        'common.unavailableTemporary': 'No disponible (límite temporal)',
        'common.unknown': 'Desconocido',
        'errors.noResults': 'No se encontraron resultados.',
        'errors.searchFailed': 'Se produjo un error durante la búsqueda. Revisa la consola.',
        'errors.restoreFailed': 'Error al restaurar la búsqueda.',
        'errors.copyArkFailed': 'No se pudo copiar el ARK',
        'notifications.dismiss': 'Cerrar notificación',
        'notifications.rateLimit': 'API limitada temporalmente (429). Nuevo intento en ~{seconds}s.',
        'notifications.searchFailed': 'La búsqueda no está disponible temporalmente.',
        'notifications.loadMoreFailed': 'No se pueden cargar más resultados por ahora.',
        'notifications.restoreFailed': 'No se puede restaurar la búsqueda por ahora.',
        'notifications.modalLoadFailed': 'No se puede cargar esta ficha por ahora.',
        'notifications.reloadFailed': 'No se puede recargar la ficha por ahora.',
        'notifications.modalRetryScheduled': 'Nuevo intento automático programado en unos minutos.',
        'actions.copied': '¡Copiado!',
        'actions.randomSearch': 'Al azar',
        'actions.favorites': 'Favoritos',
        'actions.save': 'Guardar',
        'actions.removeShort': 'Quitar',
        'actions.addToFavorites': 'Añadir a favoritos',
        'actions.removeFromFavorites': 'Quitar de favoritos',
        'favorites.title': 'Mis favoritos',
        'favorites.savedTitle': 'Imágenes guardadas',
        'favorites.empty': 'Todavía no hay imágenes guardadas.',
        'favorites.untitled': 'Sin título',
        'favorites.viewOnGallica': 'Ver la ficha de Gallica',
        'favorites.downloadHd': 'Descargar HD',
        'favorites.remove': 'Quitar de favoritos',
        'gallery.imageUnavailable': 'Imagen no disponible',
        'loading.messages': [
            'Buscando en los archivos de Gallica...',
            'Los copistas trabajan sin descanso...',
            '¿El tiempo pasa más rápido leyendo?',
            'La paciencia es una virtud...',
            'Ordenando miles de documentos...',
            'Magia algorítmica en curso...',
            'Revisando estanterías de la BnF...',
            'Sincronizando mundos digitales...',
            'Los píxeles se alinean en silencio...',
            'Casi listo...',
            'Los archiveros digitalizan a toda velocidad...',
            'Quitando polvo a los estantes del siglo XIX...',
            'Nuevos grabados están por llegar...',
            'Afinando el motor de descubrimiento...',
            'Los metadatos toman aire...',
            'Alineando registros uno por uno...',
            'Un folio más y estará listo...',
            'Las colecciones ocultas se abren despacio...',
            'El carrusel de imágenes toma impulso...',
            'Rumbo al próximo hallazgo...'
        ]
    }
};

function interpolate(template, params) {
    return String(template).replace(/\{(\w+)\}/g, (_, key) => {
        if (!params || typeof params[key] === 'undefined') return `{${key}}`;
        return String(params[key]);
    });
}

function readStoredLanguage() {
    try {
        return localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

function persistLanguage(lang) {
    try {
        localStorage.setItem(STORAGE_KEY, lang);
    } catch {
        // ignore storage failure
    }
}

function normalizeLanguage(lang) {
    if (!lang) return DEFAULT_LANGUAGE;
    const short = String(lang).toLowerCase().split('-')[0];
    return SUPPORTED_LANGUAGES.includes(short) ? short : DEFAULT_LANGUAGE;
}

function detectBrowserLanguage() {
    if (typeof navigator === 'undefined') return DEFAULT_LANGUAGE;
    return normalizeLanguage(navigator.language || navigator.userLanguage || DEFAULT_LANGUAGE);
}

function resolveInitialLanguage() {
    if (typeof window !== 'undefined') {
        try {
            const params = new URLSearchParams(window.location.search || '');
            const fromQuery = normalizeLanguage(params.get('lang'));
            if (SUPPORTED_LANGUAGES.includes(fromQuery)) {
                return fromQuery;
            }
        } catch {
            // ignore URL parsing failure
        }
    }

    const storedRaw = readStoredLanguage();
    if (storedRaw) {
        const stored = normalizeLanguage(storedRaw);
        if (SUPPORTED_LANGUAGES.includes(stored)) return stored;
    }
    const htmlLang = typeof document !== 'undefined'
        ? normalizeLanguage(document.documentElement.lang)
        : DEFAULT_LANGUAGE;
    if (SUPPORTED_LANGUAGES.includes(htmlLang)) return htmlLang;
    return detectBrowserLanguage();
}

export function t(key, params = {}) {
    const dict = messages[currentLanguage] || messages[DEFAULT_LANGUAGE];
    const fallbackDict = messages[DEFAULT_LANGUAGE];
    const value = dict?.[key] ?? fallbackDict?.[key];
    if (typeof value === 'undefined') return key;
    if (Array.isArray(value)) return value;
    return interpolate(value, params);
}

export function getCurrentLanguage() {
    return currentLanguage;
}

export function getSupportedLanguages() {
    return [...SUPPORTED_LANGUAGES];
}

export function getLoadingMessages() {
    const values = t('loading.messages');
    if (Array.isArray(values) && values.length) return values;
    return messages[DEFAULT_LANGUAGE]['loading.messages'];
}

export function applyTranslations(root = document) {
    if (!root) return;

    root.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        if (!key) return;
        el.textContent = t(key);
    });

    root.querySelectorAll('[data-i18n-html]').forEach((el) => {
        const key = el.getAttribute('data-i18n-html');
        if (!key) return;
        el.innerHTML = t(key);
    });

    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (!key) return;
        el.setAttribute('placeholder', t(key));
    });

    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const key = el.getAttribute('data-i18n-title');
        if (!key) return;
        el.setAttribute('title', t(key));
    });

    root.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        const key = el.getAttribute('data-i18n-aria-label');
        if (!key) return;
        el.setAttribute('aria-label', t(key));
    });
}

export function setLanguage(lang, options = {}) {
    const normalized = normalizeLanguage(lang);
    currentLanguage = normalized;

    if (typeof document !== 'undefined') {
        document.documentElement.lang = normalized;
    }

    if (options.persist !== false) {
        persistLanguage(normalized);
    }

    if (options.apply !== false && typeof document !== 'undefined') {
        applyTranslations(document);
    }

    listeners.forEach((listener) => {
        try {
            listener(currentLanguage);
        } catch (e) {
            console.warn('[i18n] listener failed', e);
        }
    });

    return currentLanguage;
}

export function onLanguageChange(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export function initI18n() {
    const initialLanguage = resolveInitialLanguage();
    setLanguage(initialLanguage, { persist: false, apply: true });
    return currentLanguage;
}
