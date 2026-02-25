import { startLoadingMessages, stopLoadingMessages } from './loadingMessages.js';
import { t } from './i18n.js';

const MULTIPAGE_BADGE_ICON = '<svg class="page-multipage-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="4" width="13" height="14" fill="none" stroke="currentColor" stroke-width="1.8"></rect><rect x="2" y="7" width="13" height="14" fill="none" stroke="currentColor" stroke-width="1.8"></rect></svg>';

/**
 * Vide la grille de résultats et réinitialise ses classes.
 */
export function clearResults() {
    const grid = document.getElementById('resultsGrid');
    if (grid) {
        grid.innerHTML = '';
        grid.className = ''; // Reset classes
    }
    
    // Masquer le compteur de résultats
    const resultsInfo = document.getElementById('resultsInfo');
    if (resultsInfo) {
        resultsInfo.classList.add('hidden');
    }
}

/**
 * Met à jour l'affichage du compteur de résultats.
 * @param {number|null} total - Nombre total retourné par SRU (peut être null si inconnu)
 * @param {number} loaded - Nombre d'items actuellement chargés/dans le DOM
 */
export function updateResultsCount(total, loaded) {
    const el = document.getElementById('resultsInfo');
    if (!el) return;

    // Afficher le compteur
    el.classList.remove('hidden');
    
    if (total && !isNaN(total)) {
        el.textContent = t('results.loadedTotal', { loaded, total });
    } else {
        el.textContent = t('results.loadedOnly', { loaded });
    }
}

/**
 * Met à jour le badge de page d'une carte (si item a plusieurs pages).
 * @param {number} index - Index dans state.items
 * @param {number} pageCount - Nombre de pages
 */
export function updateCardPageCount(index, pageCount) {
    const grid = document.getElementById('resultsGrid');
    if (!grid) return;

    const card = grid.querySelector(`.masonry-item[data-index="${index}"]`);
    if (!card) return;

    // Check for existing badge
    let badge = card.querySelector('.page-count-badge');
    if (pageCount && pageCount > 1) {
        const html = `<div class="page-count-badge" title="Document en plusieurs pages" aria-label="Document en plusieurs pages">${MULTIPAGE_BADGE_ICON}</div>`;
        if (badge) {
            badge.outerHTML = html;
        } else {
            const wrapper = card.querySelector('.masonry-img-wrapper');
            if (wrapper) wrapper.insertAdjacentHTML('afterbegin', html);
        }
    } else {
        // remove badge if exists
        if (badge) badge.remove();
    }
}

/**
 * Affiche la liste de suggestions sous la barre de recherche.
 * @param {Array<{ark:string,title:string}>} suggestions
 */
export function showSearchSuggestions(suggestions) {
    const container = document.getElementById('searchSuggestions');
    if (!container) return;

    container.innerHTML = '';
    if (!suggestions || suggestions.length === 0) {
        container.classList.add('hidden');
        return;
    }

    suggestions.forEach(s => {
        const div = document.createElement('div');
        div.className = 'search-suggestion-item';
        div.tabIndex = 0;
        div.innerHTML = `<div class="search-suggestion-title">${escapeHtml(s.title)}</div><div class="search-suggestion-sub">${escapeHtml(s.ark)}</div>`;
        div.addEventListener('click', () => {
            // Dispatch a custom event so main.js can handle selection
            const evt = new CustomEvent('suggestion:selected', { detail: s });
            document.dispatchEvent(evt);
        });
        container.appendChild(div);
    });

    container.classList.remove('hidden');
}

export function clearSearchSuggestions() {
    const container = document.getElementById('searchSuggestions');
    if (!container) return;
    container.innerHTML = '';
    container.classList.add('hidden');
}

// small helper to avoid raw HTML injection when using innerHTML
function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, s => {
        return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[s];
    });
}

/**
 * Met à jour l'état visuel d'un bouton favori selon si l'item est favori ou non
 * @param {HTMLElement} btn - Le bouton favori
 * @param {string} arkId - L'identifiant ARK
 */
function updateFavoriteButtonState(btn, arkId) {
    if (!btn || !arkId) return;
    
    // Vérifier si c'est un favori (on utilisera la fonction globale)
    const isFav = window.isFavorite ? window.isFavorite(arkId) : false;
    
    const saveLabel = isFav ? t('actions.removeShort') : t('actions.save');
    const labelEl = btn.querySelector('.masonry-save-label');
    if (labelEl) {
        labelEl.textContent = saveLabel;
    }

    btn.setAttribute('title', saveLabel);
    btn.setAttribute('aria-label', saveLabel);
    btn.classList.toggle('is-favorite', isFav);
}

/**
 * Affiche ou masque le loader de défilement infini.
 * @param {boolean} show - Vrai pour afficher, Faux pour masquer.
 */
export function showLoader(show) {
    const loader = document.getElementById('scrollLoader');
    if (loader) {
        if (show) loader.classList.remove('hidden');
        else loader.classList.add('hidden');
    }
    
    // Gérer les messages d'attente ludiques
    if (show) {
        const loaderText = document.getElementById('loaderText');
        startLoadingMessages(loaderText);
    } else {
        stopLoadingMessages();
    }
}

/**
 * Affiche un message d'erreur à l'utilisateur.
 * @param {string} msg - Le message à afficher.
 */
export function showError(msg) {
    const el = document.getElementById('errorMessage');
    if (el) {
        el.textContent = msg;
        el.classList.remove('hidden');
    }
}

let _notificationCounter = 0;

export function showNotification(message, type = 'info', options = {}) {
    if (!message) return;

    const durationMs = Number(options.durationMs) > 0 ? Number(options.durationMs) : 4500;
    const stack = document.getElementById('notificationStack');
    if (!stack) return;

    _notificationCounter += 1;
    const id = `notif-${Date.now()}-${_notificationCounter}`;

    const toast = document.createElement('div');
    toast.className = `app-notification app-notification-${type}`;
    toast.id = id;
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    const text = document.createElement('div');
    text.className = 'app-notification-text';
    text.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'app-notification-close';
    closeBtn.setAttribute('aria-label', t('notifications.dismiss'));
    closeBtn.textContent = '×';

    const removeToast = () => {
        if (!toast.parentNode) return;
        toast.classList.add('is-leaving');
        setTimeout(() => {
            if (toast.parentNode) toast.remove();
        }, 220);
    };

    closeBtn.addEventListener('click', removeToast);
    toast.appendChild(text);
    toast.appendChild(closeBtn);
    stack.appendChild(toast);

    requestAnimationFrame(() => {
        toast.classList.add('is-visible');
    });

    setTimeout(removeToast, durationMs);
}

/**
 * Affiche une grille d'images (cartes) dans le conteneur de résultats.
 * Utilise un layout masonry (type Pinterest) avec des hauteurs variables basées sur les dimensions réelles des images.
 * Affiche uniquement les images, sans légendes.
 * @param {Array<Object>} items - Liste des objets items (avec title, thumbnailUrl, date, imgWidth, imgHeight, pageCount, etc.).
 * @param {number} startIndex - Index de départ dans state.items pour calculer le bon index global.
 */
export function displayImageGrid(items, startIndex = 0) {
    const grid = document.getElementById('resultsGrid');
    if (!grid) return;

    // Configuration de la grille en mode masonry (grid-based)
    grid.className = 'masonry-grid';

    // Responsive columns count — same breakpoints as CSS
    function getCols() {
        const gridWidth = grid.clientWidth || window.innerWidth;
        const minCardWidth = 260;
        return Math.max(1, Math.floor(gridWidth / minCardWidth));
    }

    const cols = getCols();

    // Build and return a single card element
    function buildCard(item, globalIndex) {
        const card = document.createElement('div');
        // Style de la carte : fond sombre, bordure subtile, ombre au survol
        card.className = 'masonry-item';

        // Badge pour le nombre de pages (si > 1)
        const hasMultipageHint = !!item.isLikelyMultipage || !!(item.pageCount && item.pageCount > 1);
        const pageCountBadge = hasMultipageHint
            ? `<div class="page-count-badge" title="Document en plusieurs pages" aria-label="Document en plusieurs pages">${MULTIPAGE_BADGE_ICON}</div>`
            : '';

        // Injection du HTML de la carte
        const w = item.imgWidth || 400;
        const h = item.imgHeight || 300;

        // For the row-by-row layout we use the fixed height provided by CSS.
        // When we lack width/height metadata keep fallback class to keep ratio behavior.
        card.innerHTML = `
            <div class="masonry-img-wrapper ${(!w || !h) ? 'fallback' : ''}">
                ${pageCountBadge}
                <button class="masonry-favorite-btn" data-ark-id="${item.arkId}" data-index="${globalIndex}" title="${t('actions.save')}" aria-label="${t('actions.save')}">
                    <span class="masonry-save-label">${t('actions.save')}</span>
                </button>
                ${item.lqipUrl ? `<img src="${item.lqipUrl}" alt="${item.title}" class="masonry-lqip" aria-hidden="true" />` : ''}
                <img src="${item.thumbnailUrl}" alt="${item.title}" 
                     class="masonry-img" loading="lazy" width="${w}" height="${h}" />
            </div>
        `;

        // Ajout de l'événement de clic pour ouvrir la modale avec le BON index
        card.addEventListener('click', (e) => {
            // Ne pas ouvrir le modal si on clique sur le bouton favori
            if (e.target.closest('.masonry-favorite-btn')) return;
            openModal(globalIndex);
        });

        // expose the index as a dataset attr so the main code can observe / prefetch
        card.dataset.index = String(globalIndex);

        // Gérer le bouton favori
        const favoriteBtn = card.querySelector('.masonry-favorite-btn');
        if (favoriteBtn) {
            // Mettre à jour l'état initial du bouton
            updateFavoriteButtonState(favoriteBtn, item.arkId);
            
            // Ajouter l'event listener
            favoriteBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.toggleFavoriteFromGrid) {
                    window.toggleFavoriteFromGrid(item.arkId, favoriteBtn);
                }
            });
        }

        // Gestion du chargement pour éviter les sauts : on applique la classe loaded quand l'image est prête
        const imgEl = card.querySelector('.masonry-img');
        if (imgEl) {
            // If the browser already has the image cached -> mark loaded immediately
            if (imgEl.complete && imgEl.naturalWidth !== 0) {
                imgEl.classList.add('loaded');
                // hide lqip if present
                const lq = card.querySelector('.masonry-lqip');
                if (lq) lq.classList.add('hidden');
            } else {
                const onReady = () => {
                    imgEl.classList.add('loaded');
                    const lq = card.querySelector('.masonry-lqip');
                    if (lq) {
                        // fade out lqip
                        lq.classList.add('hidden');
                        // remove the element after transition to free memory
                        setTimeout(() => lq.remove(), 350);
                    }
                };

                imgEl.addEventListener('load', onReady, { once: true });
                imgEl.addEventListener('error', () => {
                    const lq = card.querySelector('.masonry-lqip');
                    if (lq) lq.classList.add('hidden');
                    // Replace with a small SVG placeholder so the grid remains visible
                    const placeholderSvg = `<svg xmlns='http://www.w3.org/2000/svg' width='400' height='300'><rect fill='#0b0c10' width='100%' height='100%'/><text x='50%' y='50%' fill='#6b7280' font-size='18' text-anchor='middle' dominant-baseline='middle'>${t('gallery.imageUnavailable')}</text></svg>`;
                    imgEl.src = 'data:image/svg+xml;utf8,' + encodeURIComponent(placeholderSvg);
                    imgEl.classList.add('loaded');
                }, { once: true });
            }
        }

        return card;
    }

    // Append items in full rows (grouped by `cols`) — this produces a row-by-row render
    for (let i = 0; i < items.length; i += cols) {
        const chunk = items.slice(i, i + cols);
        const frag = document.createDocumentFragment();
        for (let j = 0; j < chunk.length; j++) {
            const globalIndex = startIndex + i + j;
            frag.appendChild(buildCard(chunk[j], globalIndex));
        }
        grid.appendChild(frag);
    }
}

/**
 * Ouvre la modale pour afficher un item en détail.
 * @param {number} itemIndex - Index de l'item dans state.items.
 */
function openModal(itemIndex) {
    // Cette fonction sera importée depuis main.js
    if (window.openImageModal) {
        window.openImageModal(itemIndex);
    }
}
