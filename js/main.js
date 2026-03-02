import { fetchSRU, parseSRUResponse, parseSRUSuggestions } from './modules/api.js?v=14';
import * as UI from './modules/ui.js';
import { state, RECORDS_PER_PAGE } from './modules/state.js';
import { getURLState, updateURL, setupHistoryListener } from './modules/urlState.js';
import { initI18n, applyTranslations, setLanguage, getCurrentLanguage, t, onLanguageChange } from './modules/i18n.js';
import * as ManifestLoader from './modules/manifestLoader.js?v=4';
import * as Cache from './modules/cache.js';
import * as Favorites from './modules/favorites.js';
import { parseIntent } from './modules/intentParser.js';

console.log("[Main] Script loaded. Waiting for user interaction.");

// Requêtes aléatoires prédéfinies pour le bouton "Au hasard"
const RANDOM_QUERIES = [
    'type:photographie',
    'type:carte',
    'type:affiche',
    'type:gravure',
    'type:estampe',
    'type:plan',
    'type:dessin',
    'type:manuscrit',
    'Paris',
    'Lyon',
    'Marseille',
    'portrait',
    'paysage',
    'nature',
    'avant:1900',
    'date:1900',
    'date:1920',
    'date:1850',
    'architecture',
    'guerre',
    'mode',
    'théâtre',
    'musique',
    'danse',
    'sport',
    'transport',
    'jardin',
    'montagne',
    'mer',
    'château',
    'église',
    'rue',
    'café',
    'marché',
    'fête',
    'enfant',
    'femme',
    'costume',
    'voyage',
    'aviation'
];

let _isLoadingMore = false;
const ENABLE_BACKGROUND_MANIFEST_PREFETCH = false;
const USE_MANUAL_LOAD_MORE = true;
const INITIAL_RECORDS = 20;
const ENABLE_LQIP = false;
const MODAL_MANIFEST_TIMEOUT_MS = 7000;
const MODAL_RATE_LIMIT_RETRY_MS = 180000;
const LOAD_MORE_MAX_SCAN_PAGES = 4;
const PAGECOUNT_PREFETCH_PER_BATCH = 0;
const MANUAL_RELOAD_TIMEOUT_MS = 15000;
const _modalRetryTimers = new Map();
let _returnToFavoritesOnClose = false;

const SEO_LOCALE_MAP = {
    fr: 'fr_FR',
    en: 'en_US',
    es: 'es_ES'
};

const SEO_COPY = {
    fr: {
        siteName: 'Les Fonds Perdus',
        description: 'Les Fonds Perdus permet d’explorer et de vous perdre dans les fonds numérisés de Gallica (BnF).',
        searchDescription: 'Résultats de recherche Les Fonds Perdus pour explorer et vous perdre dans les fonds numérisés de Gallica (BnF).',
        searchLabel: 'Recherche'
    },
    en: {
        siteName: 'Les Fonds Perdus',
        description: 'Les Fonds Perdus lets you explore and get lost in the digitized collections of Gallica (BnF).',
        searchDescription: 'Search results on Les Fonds Perdus to explore and get lost in the digitized collections of Gallica (BnF).',
        searchLabel: 'Search'
    },
    es: {
        siteName: 'Les Fonds Perdus',
        description: 'Les Fonds Perdus permite explorar y perderse en los fondos digitalizados de Gallica (BnF).',
        searchDescription: 'Resultados de búsqueda en Les Fonds Perdus para explorar y perderse en los fondos digitalizados de Gallica (BnF).',
        searchLabel: 'Búsqueda'
    }
};

function syncLanguageInURL(lang) {
    const url = new URL(window.location.href);

    if (lang && lang !== 'fr') {
        url.searchParams.set('lang', lang);
    } else {
        url.searchParams.delete('lang');
    }

    const nextUrl = `${url.pathname}${url.search}${url.hash}`;
    window.history.replaceState(window.history.state, '', nextUrl);
}

function setMetaAttribute(selector, value) {
    if (typeof value !== 'string') return;
    const el = document.head.querySelector(selector);
    if (el) {
        el.setAttribute('content', value);
    }
}

function updateSeoMetadata() {
    const currentLang = getCurrentLanguage();
    const seoLang = SEO_COPY[currentLang] || SEO_COPY.fr;
    const params = new URLSearchParams(window.location.search || '');
    const activeQuery = String(state.query || params.get('search') || '').trim();

    const title = activeQuery
        ? `${seoLang.siteName} — ${seoLang.searchLabel} “${activeQuery}”`
        : seoLang.siteName;
    const description = activeQuery ? seoLang.searchDescription : seoLang.description;

    document.title = title;

    const robots = activeQuery
        ? 'noindex,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1'
        : 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1';
    setMetaAttribute('meta[name="robots"]', robots);
    setMetaAttribute('meta[name="description"]', description);
    setMetaAttribute('meta[property="og:title"]', title);
    setMetaAttribute('meta[property="og:description"]', description);
    setMetaAttribute('meta[property="og:locale"]', SEO_LOCALE_MAP[currentLang] || SEO_LOCALE_MAP.fr);
    setMetaAttribute('meta[name="twitter:title"]', title);
    setMetaAttribute('meta[name="twitter:description"]', description);

    const canonicalUrl = new URL(window.location.href);
    canonicalUrl.searchParams.delete('search');
    canonicalUrl.searchParams.delete('result');
    canonicalUrl.searchParams.delete('page');
    if (currentLang === 'fr') {
        canonicalUrl.searchParams.delete('lang');
    } else {
        canonicalUrl.searchParams.set('lang', currentLang);
    }

    const canonicalHref = `${canonicalUrl.origin}${canonicalUrl.pathname}${canonicalUrl.search}`;
    const canonicalLink = document.querySelector('link[rel="canonical"]');
    if (canonicalLink) {
        canonicalLink.setAttribute('href', canonicalHref);
    }
    setMetaAttribute('meta[property="og:url"]', canonicalHref);

    const ldJsonEl = document.getElementById('website-ldjson');
    if (ldJsonEl) {
        const baseUrl = `${canonicalUrl.origin}${canonicalUrl.pathname}`;
        const searchTarget = currentLang === 'fr'
            ? `${baseUrl}?search={search_term_string}`
            : `${baseUrl}?lang=${currentLang}&search={search_term_string}`;
        const ldJson = {
            '@context': 'https://schema.org',
            '@type': 'WebSite',
            name: 'Les Fonds Perdus',
            url: canonicalHref,
            description: seoLang.description,
            potentialAction: {
                '@type': 'SearchAction',
                target: searchTarget,
                'query-input': 'required name=search_term_string'
            },
            inLanguage: ['fr', 'en', 'es'],
            publisher: {
                '@type': 'Person',
                name: 'nanodegauss'
            }
        };
        ldJsonEl.textContent = JSON.stringify(ldJson);
    }
}

function loadingLabel() {
    return t('common.loadingEllipsis');
}

function unavailableLabel() {
    return t('common.unavailableTemporary');
}

function isRateLimitError(error) {
    const message = String(error?.message || '').toLowerCase();
    return message.includes('429') || message.includes('rate limit') || message.includes('too many requests');
}

function notifyRateLimit(error) {
    const fallbackCooldownMs = 2 * 60 * 1000;
    const cooldownMs = Math.max(ManifestLoader.getGlobalRateLimitRemainingMs(), fallbackCooldownMs);
    const seconds = Math.max(1, Math.ceil(cooldownMs / 1000));
    UI.showNotification(t('notifications.rateLimit', { seconds }), 'warning');
    console.warn('[Main] Rate limit notification:', error?.message || error);
}

function refreshLocalizedUI() {
    const hasResults = Array.isArray(state.items) && state.items.length > 0;
    const resultsInfo = document.getElementById('resultsInfo');
    if (hasResults) {
        UI.updateResultsCount(state.totalResults, state.items.length || 0);
    } else if (resultsInfo) {
        resultsInfo.textContent = t('results.zero');
    }

    updateLoadMoreControls();

    const endOfResults = document.getElementById('endOfResults');
    if (endOfResults) endOfResults.textContent = t('loadMore.end');

    const activeModal = document.getElementById('imageModal');
    const isModalOpen = activeModal && !activeModal.classList.contains('hidden');
    if (isModalOpen && state.activeItem) {
        updateModalMetadata(state.activeItem);
        updateModalLinks(state.activeItem, state.currentIndex);
        updateNavigationButtons();
    }
}

function setupLanguageSelector() {
    const selector = document.getElementById('languageSelect');
    if (!selector) return;

    selector.value = getCurrentLanguage();
    selector.addEventListener('change', (event) => {
        const value = event.target?.value || 'fr';
        setLanguage(value, { persist: true, apply: true });
    });
}

const HERO_ARKS = [
    'ark:/12148/btv1b10025648h/f21',
    'ark:/12148/btv1b53212998g',
    'ark:/12148/btv1b53036366h',
    'ark:/12148/btv1b105153955/f45',
    'ark:/12148/bpt6k8566460/f409',
    'ark:/12148/btv1b105806034',
    'ark:/12148/btv1b53293954v',
    'ark:/12148/btv1b52506706r/f792'
];

function setRandomHeroBackdrop() {
    const hero = document.getElementById('heroBackdrop');
    if (!hero || HERO_ARKS.length === 0) return;

    const pick = HERO_ARKS[Math.floor(Math.random() * HERO_ARKS.length)];
    const normalized = pick.replace(/^ark:\/\/12148\//, '');
    const url = `https://gallica.bnf.fr/iiif/${normalized}/full/2000,/0/native.jpg`;
    hero.style.backgroundImage = `url('${url}')`;
}

function createLightweightItem(ark, options = {}) {
    const isLikelyMultipage = !!options.isLikelyMultipage;
    const pageCount = options.pageCount !== undefined ? options.pageCount : null;
    const normalizedArk = String(ark || '').replace(/^ark:\/\/12148\//, '');
    const thumbnailUrl = `https://gallica.bnf.fr/iiif/${normalizedArk}/f1/full/400,/0/native.jpg`;
    const lqipUrl = ENABLE_LQIP ? `https://gallica.bnf.fr/iiif/${normalizedArk}/f1/full/40,/0/native.jpg` : '';

    return {
        arkId: normalizedArk,
        title: '',
        creator: '',
        date: '',
        type: '',
        subject: '',
        source: 'Bibliothèque nationale de France',
        cote: '',
        pageCount: pageCount,
        isLikelyMultipage,
        thumbnailUrl,
        lqipUrl,
        gallicaPageUrl: `https://gallica.bnf.fr/${normalizedArk}`,
        pageUris: null,
        imgWidth: 400,
        imgHeight: 300
    };
}

function prefetchPageCountsForBatch(startIndex, count) {
    if (!ENABLE_BACKGROUND_MANIFEST_PREFETCH) return;
    const limit = Math.max(0, Math.min(count || 0, PAGECOUNT_PREFETCH_PER_BATCH));
    if (!limit) return;

    for (let offset = 0; offset < limit; offset++) {
        enqueuePrefetch(startIndex + offset);
    }
}

function quoteSearchToken(value) {
    const normalized = String(value || '').trim().replace(/"/g, '');
    if (!normalized) return '';
    return /\s/.test(normalized) ? `"${normalized}"` : normalized;
}

function buildSearchQueryFromInputs() {
    const searchInput = document.getElementById('searchInput');
    const baseText = searchInput ? String(searchInput.value || '').trim() : '';

    const titleValue = String(document.getElementById('advancedTitleInput')?.value || '').trim();
    const authorValue = String(document.getElementById('advancedAuthorInput')?.value || '').trim();
    const subjectValue = String(document.getElementById('advancedSubjectInput')?.value || '').trim();
    const yearRaw = String(document.getElementById('advancedYearInput')?.value || '').trim();
    const typeValue = String(document.getElementById('advancedTypeSelect')?.value || '').trim();

    const parts = [];
    if (baseText) parts.push(baseText);

    const titleToken = quoteSearchToken(titleValue);
    const authorToken = quoteSearchToken(authorValue);
    const subjectToken = quoteSearchToken(subjectValue);
    const typeToken = quoteSearchToken(typeValue);

    if (titleToken) parts.push(`titre:${titleToken}`);
    if (authorToken) parts.push(`auteur:${authorToken}`);
    if (subjectToken) parts.push(`sujet:${subjectToken}`);
    if (typeToken) parts.push(`type:${typeToken}`);

    const year = yearRaw.match(/^\d{3,4}$/) ? yearRaw : '';
    if (year) parts.push(`date:${year}`);

    const advancedFiltersCount = [titleToken, authorToken, subjectToken, typeToken, year].filter(Boolean).length;
    return {
        query: parts.join(' ').trim(),
        baseText,
        hasAdvancedFilters: advancedFiltersCount > 0
    };
}


/**
 * Lance une nouvelle recherche.
 * 1. Récupère la requête utilisateur.
 * 2. Interroge l'API SRU pour obtenir les ARKs.
 * 3. Récupère les Manifests IIIF pour chaque ARK (en lots).
 * 4. Affiche les résultats.
 */
async function initNewSearch() {
    const queryInput = document.getElementById('searchInput');
    const preparedQuery = buildSearchQueryFromInputs();
    let query = preparedQuery.query;

    if (!query) return;

    // Analyser l'intention en langage naturel
    const intentResult = parseIntent(preparedQuery.baseText || query);
    if (intentResult.detected && !preparedQuery.hasAdvancedFilters) {
        console.log(`[Main] Intent detected: "${query}" → "${intentResult.transformed}"`);
        query = intentResult.transformed;
        // Mettre à jour le champ de recherche pour montrer la transformation
        if (queryInput) queryInput.value = query;
    }

    console.log(`[Main] Starting search for: ${query}`);

    // Réinitialisation de l'état
    state.query = query;
    state.items = []; // On vide la liste des items
    state.nextRecord = 1;
    state.hasMore = true;
    _isLoadingMore = false;
    _prefetchQueue.length = 0;
    _activePrefetchCount = 0;

    UI.clearResults();
    UI.showLoader(true);

    // Masquer la baseline et l'état de bienvenue
    const baselineText = document.getElementById('baselineText');
    if (baselineText) baselineText.classList.add('hidden');

    const welcomeState = document.getElementById('welcomeState');
    if (welcomeState) welcomeState.classList.add('hidden');

    const hero = document.getElementById('hero');
    if (hero) hero.classList.add('collapsed');

    // Masquer les erreurs précédentes
    const errorMessage = document.getElementById('errorMessage');
    if (errorMessage) errorMessage.classList.add('hidden');

    try {
        // 1. Fetch SRU (XML) - lot initial réduit pour limiter la charge réseau
        console.log("[Main] Fetching SRU...");
        const xmlText = await fetchSRU(query, 1, INITIAL_RECORDS);
        const { arkIds, totalRecords, recordCount, multiPageArkIds, pageCountsMap } = parseSRUResponse(xmlText);
        console.log(`[Main] Parsed ${arkIds.length} ARKs.`);

        if (!arkIds || arkIds.length === 0) {
            UI.showError(t('errors.noResults'));
            return;
        }

        // Instead of fetching full manifests for every result (which is slow and hits IIIF rate limits),
        // build lightweight items for the grid using a predictable IIIF thumb URL and fetch manifests lazily.

        // Save total results into state and update nextRecord for pagination
        state.totalResults = totalRecords || null;

        const multiPageSet = new Set(multiPageArkIds || []);
        const lightweightItems = arkIds.map((ark) => createLightweightItem(ark, {
            isLikelyMultipage: multiPageSet.has(ark),
            pageCount: pageCountsMap && pageCountsMap[ark] ? pageCountsMap[ark] : null
        }));

        // Save and render quickly — much faster because we avoid many network calls.
        const startIndex = state.items.length;
        state.items.push(...lightweightItems);
        UI.displayImageGrid(lightweightItems, startIndex);

        // Update counters (loaded / total)
        UI.updateResultsCount(state.totalResults, state.items.length);

        // update pagination state
        const initialConsumed = Number(recordCount) || arkIds.length || 0;
        state.nextRecord = (state.nextRecord || 1) + initialConsumed;
        if (state.totalResults) {
            state.hasMore = state.items.length < state.totalResults;
        } else {
            state.hasMore = initialConsumed >= INITIAL_RECORDS;
        }

        // wire the infinite scroll sentinel to fetch more when near bottom
        setupLoadMoreObserver();
        updateLoadMoreControls();

        // Prefetch a small batch of manifests to show page counts early.

    } catch (error) {
        console.error("[Main] Search failed:", error);
        if (isRateLimitError(error)) {
            notifyRateLimit(error);
        } else {
            UI.showNotification(t('notifications.searchFailed'), 'error');
        }
        UI.showError(t('errors.searchFailed'));
    } finally {
        UI.showLoader(false);
        // Mettre à jour l'URL avec la nouvelle recherche (result index à 0, page à 1)
        updateURL({ search: state.query, resultIndex: 0, page: 1 });
        updateSeoMetadata();
    }

    // Autocomplete / suggestions while typing
    let _suggestTimer = null;
    let _suggestCounter = 0;
    function setupAutocomplete() {
        const input = document.getElementById('searchInput');
        if (!input) return;

        input.addEventListener('input', (e) => {
            const q = e.target.value.trim();
            // hide suggestions for very short queries
            if (q.length < 2) { UI.clearSearchSuggestions(); return; }

            if (_suggestTimer) clearTimeout(_suggestTimer);
            _suggestTimer = setTimeout(async () => {
                const myId = ++_suggestCounter;
                try {
                    const xmlText = await fetchSRU(q, 1, 6);
                    // ignore stale responses
                    if (myId !== _suggestCounter) return;
                    const suggestions = parseSRUSuggestions(xmlText);
                    UI.showSearchSuggestions(suggestions.slice(0, 6));
                } catch (e) {
                    UI.clearSearchSuggestions();
                }
            }, 220);
        });

        // Close suggestions on blur/click outside
        document.addEventListener('click', (e) => {
            const container = document.getElementById('searchSuggestions');
            if (!container) return;
            if (!container.contains(e.target) && e.target.id !== 'searchInput') {
                UI.clearSearchSuggestions();
            }
        });

        // When user selects a suggestion from the dropdown we run a search with that value
        document.addEventListener('suggestion:selected', (ev) => {
            const s = ev.detail;
            const inputEl = document.getElementById('searchInput');
            if (inputEl) inputEl.value = s.title || s.ark;
            UI.clearSearchSuggestions();
            // Kick off a search using the chosen suggestion
            initNewSearch();
        });
    }

    // Initialize autocomplete on load
    document.addEventListener('DOMContentLoaded', () => setupAutocomplete());
}

async function loadMoreResults() {
    if (!state.hasMore || _isLoadingMore) return;
    _isLoadingMore = true;
    UI.showLoader(true);

    try {
        let totalAppended = 0;
        let scannedPages = 0;

        while (state.hasMore && scannedPages < LOAD_MORE_MAX_SCAN_PAGES && totalAppended === 0) {
            const currentStart = state.nextRecord;
            const xmlText = await fetchSRU(state.query, currentStart, RECORDS_PER_PAGE);
            const { arkIds, totalRecords, recordCount, multiPageArkIds, pageCountsMap } = parseSRUResponse(xmlText);

            state.totalResults = totalRecords || state.totalResults;

            const consumed = Number(recordCount) || 0;
            if (consumed <= 0) {
                state.hasMore = false;
                break;
            }

            state.nextRecord = currentStart + consumed;

            if (arkIds && arkIds.length > 0) {
                const multiPageSet = new Set(multiPageArkIds || []);
                const lightweightItems = arkIds.map((ark) => createLightweightItem(ark, {
                    isLikelyMultipage: multiPageSet.has(ark),
                    pageCount: pageCountsMap && pageCountsMap[ark] ? pageCountsMap[ark] : null
                }));
                const startIndex = state.items.length;
                state.items.push(...lightweightItems);
                UI.displayImageGrid(lightweightItems, startIndex);
                totalAppended += lightweightItems.length;
            }

            const reachedKnownEnd = !!state.totalResults && state.nextRecord > state.totalResults;
            const canKeepScanningUnknownTotal = !state.totalResults && consumed >= RECORDS_PER_PAGE;
            state.hasMore = !reachedKnownEnd && (!!state.totalResults || canKeepScanningUnknownTotal);
            scannedPages += 1;
        }

        if (totalAppended === 0 && scannedPages >= LOAD_MORE_MAX_SCAN_PAGES) {
            state.hasMore = false;
        }

        UI.updateResultsCount(state.totalResults, state.items.length);
        updateLoadMoreControls();
    } catch (e) {
        console.warn('loadMoreResults failed', e);
        if (isRateLimitError(e)) {
            notifyRateLimit(e);
        } else {
            UI.showNotification(t('notifications.loadMoreFailed'), 'error');
        }
    } finally {
        _isLoadingMore = false;
        UI.showLoader(false);
        updateLoadMoreControls();
    }
}

// Infinite-scroll sentinel observer
let _sentinelObserver = null;
function setupLoadMoreObserver() {
    if (USE_MANUAL_LOAD_MORE) {
        if (_sentinelObserver) {
            _sentinelObserver.disconnect();
            _sentinelObserver = null;
        }
        return;
    }

    if (_sentinelObserver) return;
    const sentinel = document.getElementById('scrollSentinel');
    if (!sentinel) return;

    _sentinelObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (entry.isIntersecting && state.hasMore) {
                loadMoreResults();
            }
        }
    }, { root: null, rootMargin: '0px', threshold: 0.1 });

    _sentinelObserver.observe(sentinel);
}

function updateLoadMoreControls() {
    const wrap = document.getElementById('loadMoreWrap');
    const btn = document.getElementById('loadMoreBtn');
    const end = document.getElementById('endOfResults');
    const hasResults = state.items && state.items.length > 0;
    const hasActiveSearch = !!(state.query && state.query.trim());

    if (!wrap || !btn || !end) return;

    if (!hasActiveSearch || !hasResults) {
        wrap.classList.add('hidden');
        end.classList.add('hidden');
        return;
    }

    if (state.hasMore) {
        end.classList.add('hidden');
        wrap.classList.remove('hidden');
        btn.disabled = !!_isLoadingMore;
        btn.textContent = _isLoadingMore ? t('loadMore.loading') : t('loadMore.cta');
    } else {
        wrap.classList.add('hidden');
        end.classList.remove('hidden');
    }
}

// Prefetch logic: observe cards and fetch manifests for near-viewport items
// Prefetch queue management (uses ManifestLoader internally)
const _prefetchQueue = [];
const PREFETCH_MAX_CONCURRENCY = 1;
const PREFETCH_DRAIN_DELAY_MS = 1200;
const PREFETCH_RATE_LIMIT_PAUSE_MS = 120000; // Pause prefetch for 2 minutes if rate limited
let _activePrefetchCount = 0;
let _backgroundPrefetchPaused = false;
let _prefetchAutopaused = false;
let _prefetchAutopausedUntil = 0;

function enqueuePrefetch(index) {
    const item = state.items[index];
    if (!item) return;
    // ManifestLoader gère les retries, backoff et deduplication intelligemment
    if (_prefetchQueue.includes(index)) return; 
    _prefetchQueue.push(index);
    drainPrefetchQueue();
}

function pauseBackgroundPrefetch() {
    _backgroundPrefetchPaused = true;
}

function resumeBackgroundPrefetch() {
    _backgroundPrefetchPaused = false;
    drainPrefetchQueue();
}

function drainPrefetchQueue() {
    if (_backgroundPrefetchPaused) return;

    if (ManifestLoader.isRateLimited()) {
        _prefetchAutopaused = true;
        _prefetchAutopausedUntil = Date.now() + PREFETCH_RATE_LIMIT_PAUSE_MS;
        return;
    }
    
    // Auto-pause protection: if prefetch detected rate limit, pause for 30s
    if (_prefetchAutopaused && Date.now() < _prefetchAutopausedUntil) {
        return;
    }
    _prefetchAutopaused = false;

    while (_activePrefetchCount < PREFETCH_MAX_CONCURRENCY && _prefetchQueue.length > 0) {
        const nextIndex = _prefetchQueue.shift();
        _activePrefetchCount += 1;

        prefetchManifestForIndex(nextIndex)
            .catch((e) => {
                console.debug('Prefetch queue item failed', e);
                // If rate limit detected, auto-pause prefetch
                if (e.message && e.message.includes('429')) {
                    console.warn('[Main] Rate limit detected in prefetch, pausing for 30s');
                    _prefetchAutopaused = true;
                    _prefetchAutopausedUntil = Date.now() + PREFETCH_RATE_LIMIT_PAUSE_MS;
                }
            })
            .finally(() => {
                _activePrefetchCount = Math.max(0, _activePrefetchCount - 1);
                setTimeout(drainPrefetchQueue, PREFETCH_DRAIN_DELAY_MS);
            });
    }
}

function setupPrefetchObserver(startIndex, count) {
    if (!ENABLE_BACKGROUND_MANIFEST_PREFETCH) return;
    if (typeof IntersectionObserver === 'undefined') return;

    const grid = document.getElementById('resultsGrid');
    if (!grid) return;

    const rootMargin = '120px 0px 120px 0px';
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target;
            const idx = Number(el.dataset.index);
            if (Number.isNaN(idx)) continue;

            // Only prefetch if within our new batch range
            if (idx >= startIndex && idx < startIndex + count) {
                enqueuePrefetch(idx);
                observer.unobserve(el);
            }
        }
    }, { root: null, rootMargin });

    // Observe only new items in the range
    for (let i = startIndex; i < startIndex + count; i++) {
        const node = grid.querySelector(`.masonry-item[data-index="${i}"]`);
        if (node) observer.observe(node);
    }
}

function normalizeContextualTerm(value) {
    if (!value) return '';
    return String(value)
        .replace(/["“”]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractYear(value) {
    if (!value) return '';
    const match = String(value).match(/\b(1[5-9]\d{2}|20\d{2})\b/);
    return match ? match[1] : '';
}

function runModalSearch(query) {
    const normalized = normalizeContextualTerm(query);
    if (!normalized) return;

    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.value = normalized;
    }

    closeModal();
    initNewSearch();
}

function clearModalRetries() {
    for (const timerId of _modalRetryTimers.values()) {
        clearTimeout(timerId);
    }
    _modalRetryTimers.clear();
}

function scheduleModalRetry(arkId, itemIndex) {
    if (!arkId || _modalRetryTimers.has(arkId)) return;
    const timerId = setTimeout(() => {
        _modalRetryTimers.delete(arkId);
        const modal = document.getElementById('imageModal');
        const isModalOpen = modal && !modal.classList.contains('hidden');
        if (!isModalOpen || state.currentIndex !== itemIndex) return;
        loadManifestForModal(itemIndex, arkId, true);
    }, MODAL_RATE_LIMIT_RETRY_MS);
    _modalRetryTimers.set(arkId, timerId);
}

function setModalSearchAction(element, query, title) {
    if (!element) return;

    if (query) {
        element.dataset.query = query;
        element.classList.add('modal-meta-link-enabled');
        element.setAttribute('role', 'button');
        element.setAttribute('tabindex', '0');
        if (title) element.setAttribute('title', title);
    } else {
        delete element.dataset.query;
        element.classList.remove('modal-meta-link-enabled');
        element.removeAttribute('role');
        element.removeAttribute('tabindex');
        element.removeAttribute('title');
    }
}

function handleModalMetaSearchAction(event) {
    const rawTarget = event.target;
    if (!(rawTarget instanceof HTMLElement)) return;

    const target = rawTarget.closest('[data-query]');
    if (!(target instanceof HTMLElement)) return;
    const query = target.dataset.query || '';
    if (!query) return;

    runModalSearch(query);
}

function handleModalMetaSearchKeyboard(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;

    const rawTarget = event.target;
    if (!(rawTarget instanceof HTMLElement)) return;
    const target = rawTarget.closest('[data-query]');
    if (!(target instanceof HTMLElement)) return;
    const query = target.dataset.query || '';
    if (!query) return;

    event.preventDefault();
    runModalSearch(query);
}

function isUnavailableMetaValue(value) {
    const normalized = String(value || '').trim();
    const localizedLoading = loadingLabel();
    const localizedUnavailable = unavailableLabel();
    return !normalized
        || normalized === localizedLoading
        || normalized === 'Chargement…'
        || normalized === localizedUnavailable
        || normalized.startsWith('Indisponible')
        || normalized.startsWith('Unavailable')
        || normalized.startsWith('No disponible');
}

function getPrioritizedTypes(item, failed) {
    if (!item || failed) return [];

    if (Array.isArray(item.types) && item.types.length) {
        return item.types
            .map((value) => normalizeContextualTerm(value))
            .filter((value) => value && !isUnavailableMetaValue(value));
    }

    const fallbackType = normalizeContextualTerm(item.type || '');
    return fallbackType && !isUnavailableMetaValue(fallbackType) ? [fallbackType] : [];
}

function renderModalTypes(modalTypeElement, item, failed) {
    if (!modalTypeElement) return;

    const types = getPrioritizedTypes(item, failed);

    if (!types.length) {
        const fallbackType = item.type && item.type.trim()
            ? item.type
            : (failed ? unavailableLabel() : loadingLabel());
        modalTypeElement.textContent = fallbackType;
        modalTypeElement.classList.remove('modal-type-list');
        return;
    }

    modalTypeElement.innerHTML = '';
    modalTypeElement.classList.add('modal-type-list');

    const fragment = document.createDocumentFragment();
    types.forEach((typeLabel) => {
        const button = document.createElement('span');
        button.className = 'modal-meta-link-enabled modal-type-pill';
        button.textContent = typeLabel;
        button.dataset.query = `type:${typeLabel}`;
        button.setAttribute('role', 'button');
        button.setAttribute('tabindex', '0');
        button.setAttribute('title', t('meta.searchValue', { value: typeLabel }));
        fragment.appendChild(button);
    });

    modalTypeElement.appendChild(fragment);
}

function getPrioritizedSubjects(item, failed) {
    if (!item || failed) return [];

    if (Array.isArray(item.subjects) && item.subjects.length) {
        return item.subjects
            .map((value) => normalizeContextualTerm(value))
            .filter((value) => value && !isUnavailableMetaValue(value));
    }

    const fallbackSubject = normalizeContextualTerm(item.subject || '');
    return fallbackSubject && !isUnavailableMetaValue(fallbackSubject) ? [fallbackSubject] : [];
}

function renderModalSubjects(modalSubjectElement, item, failed) {
    if (!modalSubjectElement) return;

    const subjects = getPrioritizedSubjects(item, failed);

    if (!subjects.length) {
        const fallbackSubject = item.subject && item.subject.trim()
            ? item.subject
            : (failed ? '—' : loadingLabel());
        modalSubjectElement.textContent = fallbackSubject;
        modalSubjectElement.classList.remove('modal-type-list');
        return;
    }

    modalSubjectElement.innerHTML = '';
    modalSubjectElement.classList.add('modal-type-list');

    const fragment = document.createDocumentFragment();
    subjects.forEach((subjectLabel) => {
        const button = document.createElement('span');
        button.className = 'modal-meta-link-enabled modal-type-pill';
        button.textContent = subjectLabel;
        button.dataset.query = `sujet:${subjectLabel}`;
        button.setAttribute('role', 'button');
        button.setAttribute('tabindex', '0');
        button.setAttribute('title', t('meta.searchValue', { value: subjectLabel }));
        fragment.appendChild(button);
    });

    modalSubjectElement.appendChild(fragment);
}

function hasManifestDetails(item) {
    if (!item) return false;
    const hasPages = !!(item.pageUris && item.pageCount !== null);
    const hasTitle = typeof item.title === 'string' && item.title.trim().length > 0;
    return hasPages && hasTitle;
}

function markManifestLoadFailed(index) {
    const current = state.items[index];
    if (!current) return;

    const updated = Object.assign({}, current, { manifestLoadStatus: 'failed' });
    state.items[index] = updated;

    const modal = document.getElementById('imageModal');
    const isModalOpen = modal && !modal.classList.contains('hidden');
    if (isModalOpen && state.currentIndex === index) {
        state.activeItem = updated;
        updateModalMetadata(updated);
        updateModalLinks(updated, index);
    }
}

async function prefetchManifestForIndex(index) {
    const item = state.items[index];
    if (!item) return;

    try {
        const manifest = await ManifestLoader.loadManifestForPrefetch(item.arkId);
        if (manifest && manifest.pageCount) {
            // Mettre à jour l'item dans state avec les données du manifest
            const merged = Object.assign({}, item, manifest);
            state.items[index] = merged;
            
            // Mettre à jour le badge de nombre de pages sur la carte
            if (manifest.pageCount > 1) {
                try {
                    UI.updateCardPageCount(index, manifest.pageCount);
                } catch (e) {
                    console.debug('[Main] Failed to update page count badge:', e);
                }
            }
        }
    } catch (e) {
        console.debug('[Main] Prefetch failed for', item.arkId);
    }
}

async function reloadCurrentManifest() {
    const itemIndex = state.currentIndex;
    const item = state.items[itemIndex];
    if (!item) return;

    const reloadBtn = document.getElementById('modalReloadBtn');
    if (reloadBtn) {
        reloadBtn.disabled = true;
        reloadBtn.textContent = t('meta.reloading');
    }

    // Start loading manifest
    pauseBackgroundPrefetch();
    try {
        console.log(`[Main] Reloading manifest for ${item.arkId}`);
        
        // Use ManifestLoader with progress callback
        const manifest = await ManifestLoader.loadManifestForReload(item.arkId, {
            onProgress: (status) => {
                console.debug(`[Main] Reload progress: ${status}`);
            }
        });

        if (!manifest) throw new Error('Empty manifest');

        // Update state and UI
        const modal = document.getElementById('imageModal');
        const isModalOpen = modal && !modal.classList.contains('hidden');
        if (isModalOpen && state.currentIndex === itemIndex) {
            const merged = Object.assign({}, item, manifest);
            merged.manifestLoadStatus = 'ready';
            state.items[itemIndex] = merged;
            state.activeItem = merged;
            
            updateModalMetadata(merged);
            updateModalLinks(merged, itemIndex);
            updateModalImage();
            
            console.log(`[Main] ✓ Manifest reloaded for ${item.arkId}`);
        }
    } catch (error) {
        console.warn(`[Main] Failed to reload manifest: ${error.message}`);
        const failureCount = ManifestLoader.getFailureCount(item.arkId);
        if (isRateLimitError(error)) {
            notifyRateLimit(error);
        } else {
            UI.showNotification(t('notifications.reloadFailed'), 'error');
        }
        if (reloadBtn) {
            reloadBtn.textContent = t('meta.reloadRetry');
        }
    } finally {
        resumeBackgroundPrefetch();
        if (reloadBtn) {
            reloadBtn.disabled = false;
            setTimeout(() => {
                reloadBtn.innerHTML = `<i class="fas fa-rotate-right"></i><span class="modal-btn-text">${t('meta.reloadCard')}</span>`;
            }, 1200);
        }
    }
}

/**
 * Ouvre la modale pour afficher un item en détail.
 * @param {number} itemIndex - Index de l'item dans state.items.
 */
function loadManifestForModal(itemIndex, arkId, isRetry = false) {
    const item = state.items[itemIndex];
    if (!item) return;

    if (!isRetry) {
        console.log(`[Main] Loading manifest for modal: ${arkId}`);
    } else {
        console.log(`[Main] Retrying manifest for modal: ${arkId}`);
    }

    ManifestLoader.loadManifestForModal(arkId).then((manifest) => {
        if (!manifest) {
            console.warn(`[Main] Empty manifest returned for ${arkId}`);
            markManifestLoadFailed(itemIndex);
            return;
        }

        const modal = document.getElementById('imageModal');
        const isModalOpen = modal && !modal.classList.contains('hidden');
        if (!isModalOpen || state.currentIndex !== itemIndex) {
            console.debug('[Main] Modal closed or index changed, skipping update');
            return;
        }

        const merged = Object.assign({}, item, manifest);
        merged.manifestLoadStatus = 'ready';
        state.items[itemIndex] = merged;
        state.activeItem = merged;

        if (merged.pageCount && merged.pageCount > 1) {
            try { UI.updateCardPageCount(itemIndex, merged.pageCount); } catch (e) { console.debug(e); }
        }

        updateModalMetadata(merged);
        updateModalLinks(merged, itemIndex);
        updateModalImage();

        console.log(`[Main] ✓ Manifest loaded for modal: ${arkId}`);
    }).catch((error) => {
        console.warn(`[Main] Failed to load manifest for modal: ${error.message}`);
        if (error.message && error.message.includes('429')) {
            notifyRateLimit(error);
            UI.showNotification(t('notifications.modalRetryScheduled'), 'info');
            scheduleModalRetry(arkId, itemIndex);
            return;
        }
        UI.showNotification(t('notifications.modalLoadFailed'), 'error');
        markManifestLoadFailed(itemIndex);
    });
}

function openImageModal(itemIndex) {
    const item = state.items[itemIndex];
    if (!item) return;

    _openModalWithItem(itemIndex);

    if (hasManifestDetails(item)) {
        console.log(`[Main] Manifest already loaded for ${item.arkId}`);
        return;
    }

    loadManifestForModal(itemIndex, item.arkId);
}

// Helper: open modal using the (possibly enriched) item in state.items
function _openModalWithItem(itemIndex) {
    const item = state.items[itemIndex];
    if (!item) return;

    state.currentIndex = itemIndex;
    state.currentPage = 1;
    state.activeItem = item;

    const modal = document.getElementById('imageModal');
    if (!modal) return;
    
    // Affichage de la modale
    modal.classList.remove('hidden');

    // Mise à jour des métadonnées
    updateModalMetadata(item);

    // Mise à jour des liens et compteurs
    updateModalLinks(item, itemIndex);

    // Affichage de la première page
    updateModalImage();

    // Mise à jour des boutons de navigation
    updateNavigationButtons();
    
    // Mettre à jour l'URL
    updateURL({ search: state.query, resultIndex: state.currentIndex, page: state.currentPage }, true);
}

/**
 * Met à jour les métadonnées dans le panneau latéral.
 */
function updateModalMetadata(item) {
    const modalTitle = document.getElementById('modalTitle');
    const modalCreator = document.getElementById('modalCreator');
    const modalDate = document.getElementById('modalDate');
    const modalType = document.getElementById('modalType');
    const modalSubject = document.getElementById('modalSubject');
    const modalSource = document.getElementById('modalSource');
    const modalCote = document.getElementById('modalCote');

    const failed = item.manifestLoadStatus === 'failed';
    const fallbackTitle = item.arkId
        ? t('modal.documentWithArk', { arkId: item.arkId })
        : t('modal.defaultTitle');

    const title = item.title && item.title.trim()
        ? item.title
        : (failed ? fallbackTitle : loadingLabel());
    const creator = item.creator && item.creator.trim()
        ? item.creator
        : (failed ? unavailableLabel() : loadingLabel());
    const date = item.date && item.date.trim()
        ? item.date
        : (failed ? unavailableLabel() : loadingLabel());
    
    if (modalTitle) modalTitle.textContent = title;
    if (modalCreator) modalCreator.textContent = creator;
    if (modalDate) modalDate.textContent = date;
    renderModalTypes(modalType, item, failed);
    renderModalSubjects(modalSubject, item, failed);
    if (modalSource) modalSource.textContent = item.source || t('meta.sourceDefault');
    if (modalCote) modalCote.textContent = item.cote || t('meta.coteDefault');
    
    // Afficher le nombre de pages si > 1
    const modalPageCountItem = document.getElementById('modalPageCountItem');
    const modalPageCount = document.getElementById('modalPageCount');
    if (item.pageCount && item.pageCount > 1) {
        if (modalPageCount) modalPageCount.textContent = item.pageCount;
        if (modalPageCountItem) modalPageCountItem.style.display = '';
    } else {
        if (modalPageCountItem) modalPageCountItem.style.display = 'none';
    }

    const authorQuery = (!failed && creator && creator !== loadingLabel() && creator !== t('common.unknown') && !creator.startsWith(unavailableLabel()))
        ? `auteur:${normalizeContextualTerm(creator)}`
        : '';
    const year = extractYear(date);
    const dateQuery = (!failed && date && date !== loadingLabel() && !date.startsWith(unavailableLabel()))
        ? `date:${year || normalizeContextualTerm(date)}`
        : '';
    setModalSearchAction(modalCreator, authorQuery, authorQuery ? t('meta.searchValue', { value: creator }) : '');
    setModalSearchAction(modalDate, dateQuery, dateQuery ? t('meta.searchValue', { value: date }) : '');
    
    // Mettre à jour le bouton favori
    updateToggleFavoriteButton();
}

/**
 * Met à jour les liens et compteurs du header.
 */
function updateModalLinks(item, itemIndex) {
    const modalCounter = document.getElementById('modalCounter');
    const modalGallicaLink = document.getElementById('modalGallicaLink');
    const modalHDLink = document.getElementById('modalHDLink');

    if (modalCounter) {
        const total = state.totalResults || state.items.length;
        modalCounter.textContent = `${itemIndex + 1} / ${total}`;
    }
    if (modalGallicaLink) modalGallicaLink.href = item.gallicaPageUrl || '#';
    if (modalHDLink) modalHDLink.href = item.thumbnailUrl || '#';
}

/**
 * Met à jour l'image affichée dans la modale.
 */
function updateModalImage() {
    const item = state.activeItem;
    if (!item) return;

    const modalImage = document.getElementById('modalImage');
    const modalImageLoader = document.getElementById('modalImageLoader');
    const modalHDLink = document.getElementById('modalHDLink');

    // Affichage du loader
    if (modalImageLoader) modalImageLoader.classList.remove('hidden');
    if (modalImage) {
        modalImage.classList.remove('loaded');
    }

    // Construction de l'URL de l'image
    let imageUrl = item.thumbnailUrl;
    let hdUrl = item.thumbnailUrl;

    if (item.pageUris && item.pageUris[state.currentPage - 1]) {
        const pageData = item.pageUris[state.currentPage - 1];
        if (pageData.serviceBase) {
            imageUrl = `${pageData.serviceBase}/full/1200,/0/default.jpg`;
            hdUrl = `${pageData.serviceBase}/full/full/0/default.jpg`;
        }
    }

    if (modalImage) {
        // Gestion du chargement de l'image
        const img = new Image();
        img.onload = () => {
            modalImage.src = imageUrl;
            modalImage.alt = `${item.title} - Page ${state.currentPage}`;
            modalImage.classList.add('loaded');
            if (modalImageLoader) modalImageLoader.classList.add('hidden');
        };
        img.onerror = () => {
            console.error('Failed to load image:', imageUrl);
            // Tentative avec l'URL de thumbnail en fallback
            modalImage.src = item.thumbnailUrl;
            modalImage.alt = `${item.title} - Page ${state.currentPage}`;
            modalImage.classList.add('loaded');
            if (modalImageLoader) modalImageLoader.classList.add('hidden');
        };
        img.src = imageUrl;
    }

    if (modalHDLink) modalHDLink.href = hdUrl;

    // Mise à jour des boutons de navigation
    updateNavigationButtons();
}

/**
 * Ferme la modale.
 */
function closeModal() {
    const modal = document.getElementById('imageModal');
    if (modal) modal.classList.add('hidden');
    state.activeItem = null;
    clearModalRetries();

    const shouldReturnToFavorites = _returnToFavoritesOnClose;
    _returnToFavoritesOnClose = false;
    if (shouldReturnToFavorites) {
        openFavoritesModal();
    }
    
    // Mettre à jour l'URL pour revenir à la liste (sans paramètres de résultat/page)
    updateURL({ search: state.query, resultIndex: 0, page: 1 }, true);
}

/**
 * Gère la navigation entre les pages d'un document.
 * @param {number} direction - 1 pour suivant, -1 pour précédent.
 */
function handlePageNavigation(direction) {
    const item = state.activeItem;
    if (!item) return;

    const newPage = state.currentPage + direction;
    if (newPage >= 1 && newPage <= (item.pageCount || 1)) {
        state.currentPage = newPage;
        updateModalImage();
        
        // Mettre à jour l'URL avec le nouveau numéro de page (replaceState pour ne pas créer d'entrée d'historique)
        updateURL({ search: state.query, resultIndex: state.currentIndex, page: state.currentPage }, true);
    }
}

/**
 * Gère la navigation entre documents (résultats).
 * @param {number} direction - 1 pour suivant, -1 pour précédent.
 */
function navigateResult(direction) {
    const newIndex = state.currentIndex + direction;
    if (newIndex >= 0 && newIndex < state.items.length) {
        openImageModal(newIndex);
    }
}

/**
 * Met à jour tous les boutons et indicateurs de navigation.
 */
function updateNavigationButtons() {
    const item = state.activeItem;
    
    // Boutons de navigation entre résultats
    const prevResultBtn = document.getElementById('prevResultBtn');
    const nextResultBtn = document.getElementById('nextResultBtn');
    if (prevResultBtn) prevResultBtn.disabled = state.currentIndex <= 0;
    if (nextResultBtn) nextResultBtn.disabled = state.currentIndex >= state.items.length - 1;

    // Boutons de navigation entre pages
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    if (prevPageBtn) prevPageBtn.disabled = state.currentPage <= 1;
    if (nextPageBtn) nextPageBtn.disabled = state.currentPage >= (item?.pageCount || 1);

    // Indicateur de page
    const pageIndicator = document.getElementById('pageIndicator');
    if (pageIndicator) {
        const pageCount = item?.pageCount || 1;
        pageIndicator.textContent = `${state.currentPage} / ${pageCount}`;
    }
    
    // Afficher/masquer la navigation de pages si document multi-pages
    const pageNavContainer = document.getElementById('pageNavContainer');
    if (pageNavContainer) {
        if (item && item.pageCount > 1) {
            pageNavContainer.style.display = 'flex';
        } else {
            pageNavContainer.style.display = 'none';
        }
    }
}

/**
 * Gère la navigation entre documents ET entre pages.
 * Si on est sur la dernière page d'un document et qu'on clique sur "Suivant",
 * on passe au document suivant (et vice-versa).
 * @param {number} direction - 1 pour suivant, -1 pour précédent.
 */
function handleButtonNavigation(direction) {
    const item = state.activeItem;
    if (!item) return;

    // D'abord, essayer de naviguer entre les pages du document actuel
    const newPage = state.currentPage + direction;

    if (newPage >= 1 && newPage >= 1 && newPage <= (item.pageCount || 1)) {
        // Navigation intra-document
        state.currentPage = newPage;
        updateModalImage();
    } else {
        // Navigation inter-documents
        navigateResult(direction);
    }
}

/**
 * Copie l'ARK du document actuel dans le presse-papier.
 */
function copyCurrentArk() {
    const item = state.activeItem;
    if (!item || !item.arkId) return;

    const arkText = `ark:/12148/${item.arkId}`;

    // Utilisation de l'API Clipboard moderne
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(arkText).then(() => {
            // Feedback visuel
            const btn = document.getElementById('modalCopyBtn');
            if (btn) {
                const label = btn.querySelector('.modal-btn-text');
                const originalText = label ? label.textContent : '';
                if (label) label.textContent = t('actions.copied');
                setTimeout(() => {
                    if (label) label.textContent = originalText || t('modal.ark');
                }, 2000);
            }
        }).catch(err => {
            console.error('Failed to copy ARK:', err);
            alert(t('errors.copyArkFailed'));
        });
    } else {
        // Fallback pour les navigateurs plus anciens
        const textArea = document.createElement('textarea');
        textArea.value = arkText;
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            document.execCommand('copy');
            const btn = document.getElementById('modalCopyBtn');
            if (btn) {
                const label = btn.querySelector('.modal-btn-text');
                const originalText = label ? label.textContent : '';
                if (label) label.textContent = t('actions.copied');
                setTimeout(() => {
                    if (label) label.textContent = originalText || t('modal.ark');
                }, 2000);
            }
        } catch (err) {
            console.error('Fallback copy failed:', err);
            alert(t('errors.copyArkFailed'));
        }
        document.body.removeChild(textArea);
    }
}

/**
 * Gère l'appui sur la touche Entrée dans la barre de recherche.
 * @param {KeyboardEvent} e - L'événement clavier.
 */
function handleEnter(e) {
    if (e.key === 'Enter') initNewSearch();
}

/**
 * Gère le clic en dehors de la modale pour la fermer.
 * @param {MouseEvent} event - L'événement de clic.
 */
function handleClickOutside(event) {
    if (event.target.id === 'imageModal') {
        closeModal();
    }
}

/**
 * Gère la navigation au clavier dans la modale.
 * Flèches gauche/droite : navigation entre RÉSULTATS (documents)
 * Échap : fermer la modale
 * @param {KeyboardEvent} event - L'événement clavier.
 */
function handleModalKeyboard(event) {
    const modal = document.getElementById('imageModal');
    // Ne gérer le clavier que si la modale est ouverte
    if (!modal || modal.classList.contains('hidden')) return;

    switch (event.key) {
        case 'ArrowLeft':
            event.preventDefault();
            navigateResult(-1); // Navigation entre résultats
            break;
        case 'ArrowRight':
            event.preventDefault();
            navigateResult(1); // Navigation entre résultats
            break;
        case 'ArrowUp':
            event.preventDefault();
            handlePageNavigation(-1); // Page précédente
            break;
        case 'ArrowDown':
            event.preventDefault();
            handlePageNavigation(1); // Page suivante
            break;
        case 'Escape':
            event.preventDefault();
            closeModal();
            break;
    }
}

// Initialisation des event listeners
document.addEventListener('DOMContentLoaded', () => {
    initI18n();
    applyTranslations(document);
    setupLanguageSelector();
    onLanguageChange((lang) => {
        syncLanguageInURL(lang);
        const selector = document.getElementById('languageSelect');
        if (selector && selector.value !== lang) selector.value = lang;
        refreshLocalizedUI();
        updateSeoMetadata();
    });
    updateSeoMetadata();

    // Initialiser le compteur de favoris
    updateFavoritesCounter();

    // Écouter les touches clavier pour la navigation
    document.addEventListener('keydown', handleModalKeyboard);
    
    // Attach search input/button handlers
    const searchInput = document.getElementById('searchInput');
    const searchBtn = document.getElementById('searchBtn');
    const searchIcon = document.querySelector('.search-icon');
    const randomBtn = document.getElementById('randomBtn');
    const favoritesBtn = document.getElementById('favoritesBtn');
    const closeFavoritesBtn = document.getElementById('closeFavoritesBtn');
    const toggleFavoriteBtn = document.getElementById('toggleFavoriteBtn');
    const advancedTitleInput = document.getElementById('advancedTitleInput');
    const advancedAuthorInput = document.getElementById('advancedAuthorInput');
    const advancedSubjectInput = document.getElementById('advancedSubjectInput');
    const advancedYearInput = document.getElementById('advancedYearInput');
    const advancedTypeSelect = document.getElementById('advancedTypeSelect');
    
    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') initNewSearch();
        });
    }

    [advancedTitleInput, advancedAuthorInput, advancedSubjectInput, advancedYearInput].forEach((field) => {
        if (!field) return;
        field.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                initNewSearch();
            }
        });
    });

    if (advancedTypeSelect) {
        advancedTypeSelect.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                initNewSearch();
            }
        });
    }
    if (searchBtn) {
        searchBtn.addEventListener('click', (e) => {
            e.preventDefault();
            initNewSearch();
        });
    }
    // Loupe comme bouton
    if (searchIcon) {
        searchIcon.addEventListener('click', (e) => {
            e.preventDefault();
            initNewSearch();
        });
    }
    
    // Bouton recherche aléatoire
    if (randomBtn) {
        randomBtn.addEventListener('click', (e) => {
            e.preventDefault();
            runRandomSearch();
        });
    }
    
    // Bouton et modal favoris
    if (favoritesBtn) {
        favoritesBtn.addEventListener('click', (e) => {
            e.preventDefault();
            openFavoritesModal();
        });
    }
    if (closeFavoritesBtn) {
        closeFavoritesBtn.addEventListener('click', (e) => {
            e.preventDefault();
            closeFavoritesModal();
        });
    }
    
    // Bouton toggle favori dans le modal image
    if (toggleFavoriteBtn) {
        toggleFavoriteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleCurrentFavorite();
        });
    }
    
    // Event listeners du modal
    const closeModalBtn = document.getElementById('closeModalBtn');
    const prevResultBtn = document.getElementById('prevResultBtn');
    const nextResultBtn = document.getElementById('nextResultBtn');
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const modalCopyBtn = document.getElementById('modalCopyBtn');
    const modalReloadBtn = document.getElementById('modalReloadBtn');
    const modalCreator = document.getElementById('modalCreator');
    const modalDate = document.getElementById('modalDate');
    const modalType = document.getElementById('modalType');
    const modalSubject = document.getElementById('modalSubject');
    const loadMoreBtn = document.getElementById('loadMoreBtn');
    
    if (closeModalBtn) closeModalBtn.addEventListener('click', (e) => { e.stopPropagation(); closeModal(); });
    if (prevResultBtn) prevResultBtn.addEventListener('click', (e) => { e.stopPropagation(); navigateResult(-1); });
    if (nextResultBtn) nextResultBtn.addEventListener('click', (e) => { e.stopPropagation(); navigateResult(1); });
    if (prevPageBtn) prevPageBtn.addEventListener('click', (e) => { e.stopPropagation(); handlePageNavigation(-1); });
    if (nextPageBtn) nextPageBtn.addEventListener('click', (e) => { e.stopPropagation(); handlePageNavigation(1); });
    if (modalCopyBtn) modalCopyBtn.addEventListener('click', (e) => { e.stopPropagation(); copyCurrentArk(); });
    if (modalReloadBtn) modalReloadBtn.addEventListener('click', (e) => { e.stopPropagation(); reloadCurrentManifest(); });
    if (modalCreator) {
        modalCreator.addEventListener('click', handleModalMetaSearchAction);
        modalCreator.addEventListener('keydown', handleModalMetaSearchKeyboard);
    }
    if (modalDate) {
        modalDate.addEventListener('click', handleModalMetaSearchAction);
        modalDate.addEventListener('keydown', handleModalMetaSearchKeyboard);
    }
    if (modalType) {
        modalType.addEventListener('click', handleModalMetaSearchAction);
        modalType.addEventListener('keydown', handleModalMetaSearchKeyboard);
    }
    if (modalSubject) {
        modalSubject.addEventListener('click', handleModalMetaSearchAction);
        modalSubject.addEventListener('keydown', handleModalMetaSearchKeyboard);
    }
    if (loadMoreBtn) loadMoreBtn.addEventListener('click', (e) => { e.preventDefault(); loadMoreResults(); });
    
    // Initialiser le listener pour les événements back/forward du navigateur
    setupHistoryListener(handleHistoryChange);
    
    // Restaurer l'état depuis l'URL si présent
    restoreStateFromURL();
    
    // Backdrop hero aléatoire
    setRandomHeroBackdrop();

    updateLoadMoreControls();
});

/**
 * Restaure l'état de l'application depuis les paramètres URL.
 * Effectue une recherche et ouvre le résultat spécifié si trouvé dans l'URL.
 */
async function restoreStateFromURL() {
    const urlState = getURLState();
    
    if (!urlState.search) {
        updateSeoMetadata();
        return; // Pas de recherche dans l'URL
    }
    
    console.log('[Main] Restoring state from URL:', urlState);
    
    // Mettre à jour l'input de recherche
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.value = urlState.search;
    }

    const baselineText = document.getElementById('baselineText');
    if (baselineText) baselineText.classList.add('hidden');

    const welcomeState = document.getElementById('welcomeState');
    if (welcomeState) welcomeState.classList.add('hidden');

    const hero = document.getElementById('hero');
    if (hero) hero.classList.add('collapsed');
    
    // Effectuer la recherche
    state.query = urlState.search;
    state.items = [];
    state.nextRecord = 1;
    state.hasMore = true;
    _isLoadingMore = false;
    _prefetchQueue.length = 0;
    _activePrefetchCount = 0;
    
    UI.clearResults();
    UI.showLoader(true);
    
    try {
        const xmlText = await fetchSRU(urlState.search, 1, INITIAL_RECORDS);
        const { arkIds, totalRecords, recordCount, multiPageArkIds, pageCountsMap } = parseSRUResponse(xmlText);
        
        if (!arkIds || arkIds.length === 0) {
            UI.showError(t('errors.noResults'));
            return;
        }
        
        state.totalResults = totalRecords || null;
        
        const multiPageSet = new Set(multiPageArkIds || []);
        const lightweightItems = arkIds.map((ark) => createLightweightItem(ark, {
            isLikelyMultipage: multiPageSet.has(ark),
            pageCount: pageCountsMap && pageCountsMap[ark] ? pageCountsMap[ark] : null
        }));
        
        const startIndex = state.items.length;
        state.items.push(...lightweightItems);
        UI.displayImageGrid(lightweightItems, startIndex);
        UI.updateResultsCount(state.totalResults, state.items.length);
        
        const restoredConsumed = Number(recordCount) || arkIds.length || 0;
        state.nextRecord = (state.nextRecord || 1) + restoredConsumed;
        if (state.totalResults) {
            state.hasMore = state.items.length < state.totalResults;
        } else {
            state.hasMore = restoredConsumed >= INITIAL_RECORDS;
        }
        
        setupLoadMoreObserver();
        updateLoadMoreControls();
        
        // Ouvrir le résultat spécifié dans l'URL si valide
        if (urlState.resultIndex >= 0 && urlState.resultIndex < state.items.length) {
            console.log('[Main] Opening result at index:', urlState.resultIndex);
            
            // Stocker la page demandée pour la restaurer après le chargement du manifest
            const requestedPage = urlState.page > 1 ? urlState.page : 1;
            
            // Ouvrir la modale et attendre le chargement du manifest
            openImageModal(urlState.resultIndex);
            
            // Si une page spécifique est demandée, naviguer à cette page après un délai
            if (requestedPage > 1) {
                setTimeout(() => {
                    const item = state.activeItem;
                    if (item && requestedPage <= (item.pageCount || 1)) {
                        state.currentPage = requestedPage;
                        updateModalImage();

                        updateURL({ search: state.query, resultIndex: state.currentIndex, page: state.currentPage }, true);
                    }
                }, 500); // Attendre que le manifest soit chargé
            }
        }
        
    } catch (error) {
        console.error("[Main] Restore from URL failed:", error);
        if (isRateLimitError(error)) {
            notifyRateLimit(error);
        } else {
            UI.showNotification(t('notifications.restoreFailed'), 'error');
        }
        UI.showError(t('errors.restoreFailed'));
    } finally {
        UI.showLoader(false);
        updateSeoMetadata();
    }
}

/**
 * Gère les changements d'URL via back/forward du navigateur.
 * @param {Object} urlState - { search, resultIndex, page }
 */
function handleHistoryChange(urlState) {
    console.log('[Main] History changed:', urlState);
    
    // Fermer la modale si elle est ouverte
    closeModal();
    
    // Restaurer l'état depuis l'URL
    restoreStateFromURL();
}

/**
 * Lance une recherche aléatoire
 */
function runRandomSearch() {
    const randomQuery = RANDOM_QUERIES[Math.floor(Math.random() * RANDOM_QUERIES.length)];
    console.log('[Main] Running random search:', randomQuery);
    
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.value = randomQuery;
    }
    
    initNewSearch();
}

/**
 * Ouvre le modal des favoris
 */
function openFavoritesModal() {
    const modal = document.getElementById('favoritesModal');
    if (!modal) return;
    
    renderFavoritesList();
    updateFavoritesCounter();
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
}

/**
 * Ferme le modal des favoris
 */
function closeFavoritesModal() {
    const modal = document.getElementById('favoritesModal');
    if (!modal) return;
    
    modal.classList.add('hidden');
    document.body.style.overflow = '';
}

/**
 * Affiche la liste des favoris dans le modal
 */
function renderFavoritesList() {
    const container = document.getElementById('favoritesGrid');
    if (!container) return;
    
    const favorites = Favorites.getAllFavorites();
    
    if (favorites.length === 0) {
        container.classList.add('is-empty');
        container.innerHTML = `<p class="favorites-empty-message">${t('favorites.empty')}</p>`;
        updateFavoritesCounter();
        return;
    }

    container.classList.remove('is-empty');
    
    container.innerHTML = favorites.map(item => `
        <div class="favorite-item" data-ark="${item.arkId}">
            <div class="favorite-thumbnail-wrap" onclick="openFavoriteInModal('${item.arkId}')" style="cursor: pointer;">
                <img src="${item.thumbnailUrl}" alt="${item.title || item.arkId}" class="favorite-thumbnail">
                <button class="favorite-remove-btn" onclick="event.stopPropagation(); removeFavoriteFromList('${item.arkId}')" title="${t('favorites.remove')}">
                    <i class="fas fa-times"></i>
                </button>
            </div>
            <div class="favorite-meta">
                <h4 class="favorite-title">${item.title || t('favorites.untitled')}</h4>
                ${item.creator ? `<p class="favorite-creator">${item.creator}</p>` : ''}
                ${item.date ? `<p class="favorite-date">${item.date}</p>` : ''}
            </div>
            <div class="favorite-actions">
                <a href="https://gallica.bnf.fr/${item.arkId}" target="_blank" rel="noopener noreferrer" class="favorite-link-btn" title="${t('favorites.viewOnGallica')}" aria-label="${t('favorites.viewOnGallica')}">
                    <i class="fas fa-external-link-alt"></i>
                </a>
                <a href="${item.thumbnailUrl.replace('/400,/', '/full/')}" target="_blank" rel="noopener noreferrer" class="favorite-download-btn" title="${t('favorites.downloadHd')}" aria-label="${t('favorites.downloadHd')}">
                    <i class="fas fa-download"></i>
                </a>
            </div>
        </div>
    `).join('');
    updateFavoritesCounter();
}

/**
 * Retire un favori de la liste et met à jour l'affichage
 */
function removeFavoriteFromList(arkId) {
    Favorites.removeFavorite(arkId);
    renderFavoritesList();
    updateFavoritesCounter();
    
    // Mettre à jour le bouton favori dans le modal si c'est l'item actif
    if (state.activeItem && state.activeItem.arkId === arkId) {
        updateToggleFavoriteButton();
    }
}

/**
 * Met à jour le compteur de favoris dans le header
 */
function updateFavoritesCounter() {
    const counter = document.getElementById('favoritesCounter');
    if (!counter) return;
    
    const count = Favorites.getFavoritesCount();
    counter.textContent = count;
    counter.classList.toggle('hidden', count === 0);
}

/**
 * Toggle le statut favori de l'item actuel
 */
function toggleCurrentFavorite() {
    if (!state.activeItem) return;
    
    const isFav = Favorites.toggleFavorite(state.activeItem);
    console.log('[Main] Toggled favorite:', state.activeItem.arkId, isFav);
    
    updateToggleFavoriteButton();
    updateFavoritesCounter();
}

/**
 * Met à jour l'apparence du bouton favori selon l'état
 */
function updateToggleFavoriteButton() {
    const btn = document.getElementById('toggleFavoriteBtn');
    if (!btn || !state.activeItem) return;
    
    const isFav = Favorites.isFavorite(state.activeItem.arkId);
    const labelEl = btn.querySelector('.modal-favorite-label');

    const label = isFav ? t('actions.removeShort') : t('actions.save');
    if (labelEl) {
        labelEl.textContent = label;
    }
    
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', label);
    btn.classList.toggle('is-favorite', isFav);
}

/**
 * Ouvre le modal pour un favori depuis la liste des favoris
 */
function openFavoriteInModal(arkId) {
    _returnToFavoritesOnClose = true;
    // Fermer le modal favoris
    closeFavoritesModal();
    
    // Chercher l'item dans les résultats actuels
    const itemIndex = state.items.findIndex(item => item.arkId === arkId);
    
    if (itemIndex >= 0) {
        // L'item est déjà dans les résultats, l'ouvrir directement
        openImageModal(itemIndex);
    } else {
        // L'item n'est pas dans les résultats actuels, effectuer une recherche
        const searchInput = document.getElementById('searchInput');
        if (searchInput) {
            searchInput.value = arkId;
        }
        
        // Lancer la recherche
        initNewSearch().then(() => {
            // Une fois la recherche terminée, ouvrir le premier résultat
            if (state.items.length > 0) {
                openImageModal(0);
            }
        });
    }
}

/**
 * Réinitialise la recherche en vidant le champ et revenant à l'état initial.
 */
function resetSearch() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.value = '';
    }

    const advancedFields = ['advancedTitleInput', 'advancedAuthorInput', 'advancedSubjectInput', 'advancedYearInput'];
    advancedFields.forEach((fieldId) => {
        const field = document.getElementById(fieldId);
        if (field) field.value = '';
    });

    const advancedType = document.getElementById('advancedTypeSelect');
    if (advancedType) advancedType.value = '';
    
    // Fermer la modale si elle est ouverte
    closeModal();
    
    // Réinitialiser l'état
    state.query = '';
    state.items = [];
    state.nextRecord = 1;
    state.hasMore = true;
    state.currentIndex = 0;
    state.currentPage = 1;
    state.activeItem = null;
    _isLoadingMore = false;
    
    // Vider les résultats
    UI.clearResults();
    
    // Revenir à l'URL de base (sans paramètres)
    updateURL({ search: '', resultIndex: 0, page: 1 }, true);
    updateSeoMetadata();
    
    // Afficher l'état de bienvenue et la baseline
    const welcomeState = document.getElementById('welcomeState');
    if (welcomeState) {
        welcomeState.classList.remove('hidden');
    }
    
    const baselineText = document.getElementById('baselineText');
    if (baselineText) {
        baselineText.classList.remove('hidden');
    }

    const hero = document.getElementById('hero');
    if (hero) {
        hero.classList.remove('collapsed');
    }
    
    const errorMessage = document.getElementById('errorMessage');
    if (errorMessage) {
        errorMessage.classList.add('hidden');
    }
    
    const resultsInfo = document.getElementById('resultsInfo');
    if (resultsInfo) {
        resultsInfo.textContent = t('results.zero');
    }

    updateLoadMoreControls();
    
    console.log('[Main] Search reset');
}

// Export to window uniquement pour les fonctions nécessaires depuis le HTML
window.openImageModal = openImageModal;
window.handleClickOutside = handleClickOutside;
window.resetSearch = resetSearch;
window.removeFavoriteFromList = removeFavoriteFromList;
window.openFavoriteInModal = openFavoriteInModal;
window.closeFavoritesModal = closeFavoritesModal;

// Fonctions pour les favoris depuis la grille
window.isFavorite = (arkId) => Favorites.isFavorite(arkId);
window.toggleFavoriteFromGrid = (arkId, buttonElement) => {
    const item = state.items.find(i => i.arkId === arkId);
    if (!item) return;
    
    const isFav = Favorites.toggleFavorite(item);
    
    // Mettre à jour l'apparence du bouton
    if (buttonElement) {
        const buttonLabel = isFav ? t('actions.removeShort') : t('actions.save');
        buttonElement.setAttribute('title', buttonLabel);
        buttonElement.setAttribute('aria-label', buttonLabel);
        const labelEl = buttonElement.querySelector('.masonry-save-label');
        if (labelEl) {
            labelEl.textContent = buttonLabel;
        }
        buttonElement.classList.toggle('is-favorite', isFav);
    }
    
    // Mettre à jour le compteur
    updateFavoritesCounter();
};
window.runRandomSearch = runRandomSearch;
window.openFavoritesModal = openFavoritesModal;
window.closeFavoritesModal = closeFavoritesModal;
window.removeFavoriteFromList = removeFavoriteFromList;
window.toggleCurrentFavorite = toggleCurrentFavorite;
