import { fetchSRU, parseSRUResponse, parseSRUSuggestions, fetchManifestData, fetchSuggestions } from './modules/api.js';
import * as UI from './modules/ui.js';
import { state, RECORDS_PER_PAGE } from './modules/state.js';
import { getURLState, updateURL, setupHistoryListener } from './modules/urlState.js';
import { debounce } from './modules/utils.js';

console.log("[Main] Script loaded. Waiting for user interaction.");

import * as Cache from './modules/cache.js';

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

/**
 * Lance une nouvelle recherche.
 * 1. Récupère la requête utilisateur.
 * 2. Interroge l'API SRU pour obtenir les ARKs.
 * 3. Récupère les Manifests IIIF pour chaque ARK (en lots).
 * 4. Affiche les résultats.
 */
async function initNewSearch() {
    const queryInput = document.getElementById('searchInput');
    const query = queryInput ? queryInput.value.trim() : "";

    if (!query) return;

    console.log(`[Main] Starting search for: ${query}`);

    // Réinitialisation de l'état
    state.query = query;
    state.items = []; // On vide la liste des items
    state.nextRecord = 1;
    state.hasMore = true;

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
        // 1. Fetch SRU (XML) - 50 items pour commencer
        console.log("[Main] Fetching SRU...");
        const xmlText = await fetchSRU(query, 1, 50);
        const { arkIds, totalRecords } = parseSRUResponse(xmlText);
        console.log(`[Main] Parsed ${arkIds.length} ARKs.`);

        if (!arkIds || arkIds.length === 0) {
            UI.showError("Aucun résultat trouvé.");
            return;
        }

        // Instead of fetching full manifests for every result (which is slow and hits IIIF rate limits),
        // build lightweight items for the grid using a predictable IIIF thumb URL and fetch manifests lazily.

        // Save total results into state and update nextRecord for pagination
        state.totalResults = totalRecords || null;

        const lightweightItems = arkIds.map(ark => {
            const normalizedArk = ark.replace(/^ark:\/\/12148\//, '');
            const thumbnailUrl = `https://gallica.bnf.fr/iiif/${normalizedArk}/f1/full/400,/0/native.jpg`;
            const lqipUrl = `https://gallica.bnf.fr/iiif/${normalizedArk}/f1/full/40,/0/native.jpg`;

            return {
                arkId: normalizedArk,
                title: '',
                creator: '',
                date: '',
                type: '',
                source: 'Bibliothèque nationale de France',
                cote: '',
                pageCount: null,
                thumbnailUrl,
                lqipUrl,
                gallicaPageUrl: `https://gallica.bnf.fr/${normalizedArk}`,
                pageUris: null,
                imgWidth: 400,
                imgHeight: 300
            };
        });

        // Save and render quickly — much faster because we avoid many network calls.
        const startIndex = state.items.length;
        state.items.push(...lightweightItems);
        UI.displayImageGrid(lightweightItems, startIndex);

        // Update counters (loaded / total)
        UI.updateResultsCount(state.totalResults, state.items.length);

        // update pagination state
        state.nextRecord = (state.nextRecord || 1) + arkIds.length;
        state.hasMore = state.totalResults ? (state.items.length < state.totalResults) : true;

        // wire the infinite scroll sentinel to fetch more when near bottom
        setupLoadMoreObserver();

        // Setup a prefetch observer so we fetch manifests for items that become visible
        // (lazy prefetch to speed up modal opens while remaining conservative).
        setupPrefetchObserver(startIndex, lightweightItems.length);

    } catch (error) {
        console.error("[Main] Search failed:", error);
        UI.showError("Une erreur est survenue lors de la recherche. Vérifiez la console.");
    } finally {
        UI.showLoader(false);
        // Mettre à jour l'URL avec la nouvelle recherche (result index à 0, page à 1)
        updateURL({ search: state.query, resultIndex: 0, page: 1 });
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
    if (!state.hasMore) return;
    UI.showLoader(true);

    try {
        const xmlText = await fetchSRU(state.query, state.nextRecord, RECORDS_PER_PAGE);
        const { arkIds, totalRecords } = parseSRUResponse(xmlText);

        state.totalResults = totalRecords || state.totalResults;

        const lightweightItems = arkIds.map(ark => {
            const thumbnailUrl = `https://gallica.bnf.fr/iiif/${ark}/f1/full/400,/0/native.jpg`;
            const lqipUrl = `https://gallica.bnf.fr/iiif/${ark}/f1/full/40,/0/native.jpg`;
            return {
                arkId: ark,
                title: '',
                creator: '',
                date: '',
                type: '',
                source: 'Bibliothèque nationale de France',
                cote: '',
                pageCount: null,
                thumbnailUrl,
                lqipUrl,
                gallicaPageUrl: `https://gallica.bnf.fr/${ark}`,
                pageUris: null,
                imgWidth: 400,
                imgHeight: 300
            };
        });

        const startIndex = state.items.length;
        state.items.push(...lightweightItems);
        UI.displayImageGrid(lightweightItems, startIndex);

        state.nextRecord += arkIds.length;
        state.hasMore = state.totalResults ? (state.items.length < state.totalResults) : true;

        // update counters and prefetch observers for new chunk
        UI.updateResultsCount(state.totalResults, state.items.length);
        setupPrefetchObserver(startIndex, lightweightItems.length);
    } catch (e) {
        console.warn('loadMoreResults failed', e);
    } finally {
        UI.showLoader(false);
    }
}

// Infinite-scroll sentinel observer
let _sentinelObserver = null;
function setupLoadMoreObserver() {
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

// Prefetch logic: observe cards and fetch manifests for near-viewport items
const _fetching = new Set();
function setupPrefetchObserver(startIndex, count) {
    if (typeof IntersectionObserver === 'undefined') return;

    const grid = document.getElementById('resultsGrid');
    if (!grid) return;

    const rootMargin = '400px 0px 400px 0px';
    const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            const el = entry.target;
            const idx = Number(el.dataset.index);
            if (Number.isNaN(idx)) continue;

            // Only prefetch if within our new batch range
            if (idx >= startIndex && idx < startIndex + count) {
                prefetchManifestForIndex(idx);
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

async function prefetchManifestForIndex(index) {
    if (_fetching.has(index)) return;
    const item = state.items[index];
    if (!item || (item.pageUris && item.pageCount !== null)) return;

    _fetching.add(index);
    try {
        const full = await fetchManifestData(item.arkId);
        if (full) {
            const merged = Object.assign({}, item, full);
            state.items[index] = merged;
            // update UI with pageCount if we discovered it
            if (merged.pageCount && merged.pageCount > 1) {
                try { UI.updateCardPageCount(index, merged.pageCount); } catch (e) { console.debug(e); }
            }
        }
    } catch (e) {
        console.warn('Prefetch manifest failed for', item && item.arkId, e);
    } finally {
        _fetching.delete(index);
    }
}

/**
 * Ouvre la modale pour afficher un item en détail.
 * @param {number} itemIndex - Index de l'item dans state.items.
 */
function openImageModal(itemIndex) {
    let item = state.items[itemIndex];
    if (!item) return;

    // If we already have manifest details, open immediately.
    if (item.pageUris && item.pageCount !== null) {
        _openModalWithItem(itemIndex);
        return;
    }

    // Otherwise, fetch the full manifest on demand and merge it into state.items for future use.
    (async () => {
        if (!item.pageUris || item.pageCount === null) {
            try {
                const full = await fetchManifestData(item.arkId);
                if (full) {
                    // merge fields into the existing item object
                    const merged = Object.assign({}, item, full);
                    state.items[itemIndex] = merged;
                    item = merged;
                    // ensure activeItem in state is updated if needed
                    if (state.currentIndex === itemIndex) state.activeItem = merged;
                }
            } catch (e) {
                console.warn('Failed to lazily load manifest for modal', e);
            }
        }
        // Continue to open modal with enriched item
        _openModalWithItem(itemIndex);
    })();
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
    const modalSource = document.getElementById('modalSource');
    const modalCote = document.getElementById('modalCote');

    if (modalTitle) modalTitle.textContent = item.title || 'Sans titre';
    if (modalCreator) modalCreator.textContent = item.creator || 'Inconnu';
    if (modalDate) modalDate.textContent = item.date || 'Non spécifié';
    if (modalType) modalType.textContent = item.type || 'Non spécifié';
    if (modalSource) modalSource.textContent = item.source || 'Bibliothèque nationale de France';
    if (modalCote) modalCote.textContent = item.cote || 'Non spécifié';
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
                const originalHTML = btn.innerHTML;
                btn.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> <span class="hidden sm:inline">Copié !</span>';
                setTimeout(() => {
                    btn.innerHTML = originalHTML;
                }, 2000);
            }
        }).catch(err => {
            console.error('Failed to copy ARK:', err);
            alert('Impossible de copier l\'ARK');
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
                const originalHTML = btn.innerHTML;
                btn.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i> <span class="hidden sm:inline">Copié !</span>';
                setTimeout(() => {
                    btn.innerHTML = originalHTML;
                }, 2000);
            }
        } catch (err) {
            console.error('Fallback copy failed:', err);
            alert('Impossible de copier l\'ARK');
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
        case 'Escape':
            event.preventDefault();
            closeModal();
            break;
    }
}

/**
 * Affiche les suggestions d'autocomplete
 */
function showSuggestions(suggestions) {
    const suggestionsContainer = document.getElementById('searchSuggestions');
    if (!suggestionsContainer) return;
    
    if (!suggestions || suggestions.length === 0) {
        suggestionsContainer.classList.add('hidden');
        return;
    }
    
    // Filtrer les titres trop longs ou peu pertinents, limiter à 5
    const filtered = suggestions
        .filter(sug => sug.title && sug.title.length > 0 && sug.title.length < 120)
        .slice(0, 5);
    
    if (filtered.length === 0) {
        suggestionsContainer.classList.add('hidden');
        return;
    }
    
    suggestionsContainer.innerHTML = filtered.map(sug => {
        // Tronquer intelligemment : garder les 60 premiers caractères
        const displayTitle = sug.title.length > 60 ? sug.title.substring(0, 60) + '...' : sug.title;
        // Échapper les guillemets pour l'attribut HTML
        const escapedTitle = sug.title.replace(/"/g, '&quot;');
        return `<div class="suggestion-item" data-query="${escapedTitle}">${displayTitle}</div>`;
    }).join('');
    
    suggestionsContainer.classList.remove('hidden');
    
    // Ajouter les event listeners sur les suggestions
    suggestionsContainer.querySelectorAll('.suggestion-item').forEach(item => {
        item.addEventListener('click', () => {
            const query = item.getAttribute('data-query');
            const searchInput = document.getElementById('searchInput');
            if (searchInput) {
                searchInput.value = query;
                initNewSearch();
            }
            suggestionsContainer.classList.add('hidden');
        });
    });
}

/**
 * Fonction debounced pour récupérer les suggestions
 */
const handleAutocomplete = debounce(async (query) => {
    if (!query || query.length < 3) {
        const suggestionsContainer = document.getElementById('searchSuggestions');
        if (suggestionsContainer) suggestionsContainer.classList.add('hidden');
        return;
    }
    
    try {
        const suggestions = await fetchSuggestions(query);
        showSuggestions(suggestions);
    } catch (error) {
        console.error('[Autocomplete] Error fetching suggestions:', error);
    }
}, 300); // Attendre 300ms après la dernière frappe

// Initialisation des event listeners
document.addEventListener('DOMContentLoaded', () => {
    // Écouter les touches clavier pour la navigation
    document.addEventListener('keydown', handleModalKeyboard);
    
    // Attach search input/button handlers
    const searchInput = document.getElementById('searchInput');
    const searchBtn = document.getElementById('searchBtn');
    const searchIcon = document.querySelector('.search-icon');
    
    if (searchInput) {
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                // Masquer les suggestions et lancer la recherche
                const suggestionsContainer = document.getElementById('searchSuggestions');
                if (suggestionsContainer) suggestionsContainer.classList.add('hidden');
                initNewSearch();
            } else if (e.key === 'Escape') {
                // Masquer les suggestions avec Échap
                const suggestionsContainer = document.getElementById('searchSuggestions');
                if (suggestionsContainer) suggestionsContainer.classList.add('hidden');
            }
        });
        
        // Autocomplete pendant la frappe
        searchInput.addEventListener('input', (e) => {
            handleAutocomplete(e.target.value.trim());
        });
        
        // Masquer les suggestions quand on clique ailleurs
        searchInput.addEventListener('blur', () => {
            // Petit délai pour permettre le clic sur une suggestion
            setTimeout(() => {
                const suggestionsContainer = document.getElementById('searchSuggestions');
                if (suggestionsContainer) suggestionsContainer.classList.add('hidden');
            }, 200);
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
    
    // Event listeners du modal
    const closeModalBtn = document.getElementById('closeModalBtn');
    const prevResultBtn = document.getElementById('prevResultBtn');
    const nextResultBtn = document.getElementById('nextResultBtn');
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const modalCopyBtn = document.getElementById('modalCopyBtn');
    
    if (closeModalBtn) closeModalBtn.addEventListener('click', (e) => { e.stopPropagation(); closeModal(); });
    if (prevResultBtn) prevResultBtn.addEventListener('click', (e) => { e.stopPropagation(); navigateResult(-1); });
    if (nextResultBtn) nextResultBtn.addEventListener('click', (e) => { e.stopPropagation(); navigateResult(1); });
    if (prevPageBtn) prevPageBtn.addEventListener('click', (e) => { e.stopPropagation(); handlePageNavigation(-1); });
    if (nextPageBtn) nextPageBtn.addEventListener('click', (e) => { e.stopPropagation(); handlePageNavigation(1); });
    if (modalCopyBtn) modalCopyBtn.addEventListener('click', (e) => { e.stopPropagation(); copyCurrentArk(); });
    
    // Initialiser le listener pour les événements back/forward du navigateur
    setupHistoryListener(handleHistoryChange);
    
    // Restaurer l'état depuis l'URL si présent
    restoreStateFromURL();
    
    // Backdrop hero aléatoire
    setRandomHeroBackdrop();
});

/**
 * Restaure l'état de l'application depuis les paramètres URL.
 * Effectue une recherche et ouvre le résultat spécifié si trouvé dans l'URL.
 */
async function restoreStateFromURL() {
    const urlState = getURLState();
    
    if (!urlState.search) return; // Pas de recherche dans l'URL
    
    console.log('[Main] Restoring state from URL:', urlState);
    
    // Mettre à jour l'input de recherche
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.value = urlState.search;
    }

    const baselineText = document.getElementById('baselineText');
    if (baselineText) baselineText.classList.add('hidden');

    const hero = document.getElementById('hero');
    if (hero) hero.classList.add('collapsed');
    
    // Effectuer la recherche
    state.query = urlState.search;
    state.items = [];
    state.nextRecord = 1;
    state.hasMore = true;
    
    UI.clearResults();
    UI.showLoader(true);
    
    try {
        const xmlText = await fetchSRU(urlState.search, 1, 50);
        const { arkIds, totalRecords } = parseSRUResponse(xmlText);
        
        if (!arkIds || arkIds.length === 0) {
            UI.showError("Aucun résultat trouvé.");
            return;
        }
        
        state.totalResults = totalRecords || null;
        
        const lightweightItems = arkIds.map(ark => {
            const normalizedArk = ark.replace(/^ark:\/\/12148\//, '');
            const thumbnailUrl = `https://gallica.bnf.fr/iiif/${normalizedArk}/f1/full/400,/0/native.jpg`;
            const lqipUrl = `https://gallica.bnf.fr/iiif/${normalizedArk}/f1/full/40,/0/native.jpg`;
            
            return {
                arkId: normalizedArk,
                title: '',
                creator: '',
                date: '',
                type: '',
                source: 'Bibliothèque nationale de France',
                cote: '',
                pageCount: null,
                thumbnailUrl,
                lqipUrl,
                gallicaPageUrl: `https://gallica.bnf.fr/${normalizedArk}`,
                pageUris: null,
                imgWidth: 400,
                imgHeight: 300
            };
        });
        
        const startIndex = state.items.length;
        state.items.push(...lightweightItems);
        UI.displayImageGrid(lightweightItems, startIndex);
        UI.updateResultsCount(state.totalResults, state.items.length);
        
        state.nextRecord = (state.nextRecord || 1) + arkIds.length;
        state.hasMore = state.totalResults ? (state.items.length < state.totalResults) : true;
        
        setupLoadMoreObserver();
        setupPrefetchObserver(startIndex, lightweightItems.length);
        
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
        UI.showError("Erreur lors de la restauration de la recherche.");
    } finally {
        UI.showLoader(false);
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
 * Réinitialise la recherche en vidant le champ et revenant à l'état initial.
 */
function resetSearch() {
    const searchInput = document.getElementById('searchInput');
    if (searchInput) {
        searchInput.value = '';
    }
    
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
    
    // Vider les résultats
    UI.clearResults();
    
    // Revenir à l'URL de base (sans paramètres)
    updateURL({ search: '', resultIndex: 0, page: 1 }, true);
    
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
        resultsInfo.textContent = '0 résultats';
    }
    
    console.log('[Main] Search reset');
}

// Export to window uniquement pour les fonctions nécessaires depuis le HTML
window.openImageModal = openImageModal;
window.handleClickOutside = handleClickOutside;
window.resetSearch = resetSearch;
