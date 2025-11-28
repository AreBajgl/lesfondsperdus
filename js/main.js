import { fetchSRU, parseSRUResponse, fetchManifestData } from './modules/api.js';
import * as UI from './modules/ui.js';
import { state } from './modules/state.js';

console.log("[Main] Script loaded. Waiting for user interaction.");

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

    // Masquer les erreurs précédentes
    const errorMessage = document.getElementById('errorMessage');
    if (errorMessage) errorMessage.classList.add('hidden');

    try {
        // 1. Fetch SRU (XML) - 50 items pour commencer
        console.log("[Main] Fetching SRU...");
        const xmlText = await fetchSRU(query, 1, 50);
        const arkIds = parseSRUResponse(xmlText);
        console.log(`[Main] Parsed ${arkIds.length} ARKs.`);

        if (arkIds.length === 0) {
            UI.showError("Aucun résultat trouvé.");
            return;
        }

        // 2. Fetch Manifests in Batches (pour ne pas surcharger le navigateur/réseau)
        // IMPORTANT : Limitation API Gallica - 5 requêtes/minute pour IIIF
        // On réduit à 3 requêtes par batch et on attend 3s entre chaque batch
        const BATCH_SIZE = 3;

        for (let i = 0; i < arkIds.length; i += BATCH_SIZE) {
            const batch = arkIds.slice(i, i + BATCH_SIZE);
            console.log(`[Main] Fetching batch ${Math.floor(i / BATCH_SIZE) + 1}/${Math.ceil(arkIds.length / BATCH_SIZE)}`);

            // On lance les requêtes en parallèle pour ce lot
            const promises = batch.map(ark => fetchManifestData(ark).catch(e => {
                console.warn(`Failed to load manifest for ${ark}`, e);
                return null;
            }));

            const results = await Promise.all(promises);
            const validItems = results.filter(item => item !== null);

            // Récupération de l'index de départ avant d'ajouter les nouveaux items
            const startIndex = state.items.length;

            // Mise à jour de l'état global
            state.items.push(...validItems);

            // Rendu Progressif : On affiche ce lot immédiatement avec le bon index
            UI.displayImageGrid(validItems, startIndex);

            console.log(`[Main] Batch loaded: ${validItems.length} items.`);

            // DÉLAI entre les batches pour respecter les limites de l'API (3 secondes)
            // Sauf pour le dernier batch
            if (i + BATCH_SIZE < arkIds.length) {
                console.log(`[Main] Waiting 3s before next batch...`);
                await new Promise(resolve => setTimeout(resolve, 3000));
            }
        }

        console.log(`[Main] All items loaded. Total: ${state.items.length}.`);

    } catch (error) {
        console.error("[Main] Search failed:", error);
        UI.showError("Une erreur est survenue lors de la recherche. Vérifiez la console.");
    } finally {
        UI.showLoader(false);
    }
}

/**
 * Ouvre la modale pour afficher un item en détail.
 * @param {number} itemIndex - Index de l'item dans state.items.
 */
function openImageModal(itemIndex) {
    const item = state.items[itemIndex];
    if (!item) return;

    state.currentIndex = itemIndex;
    state.currentPage = 1;
    state.activeItem = item;

    const modal = document.getElementById('imageModal');
    const modalImage = document.getElementById('modalImage');
    const modalTitle = document.getElementById('modalTitle');
    const modalCreator = document.getElementById('modalCreator');
    const modalDate = document.getElementById('modalDate');
    const modalType = document.getElementById('modalType');
    const modalSource = document.getElementById('modalSource');
    const modalCote = document.getElementById('modalCote');
    const modalCounter = document.getElementById('modalCounter');
    const modalGallicaLink = document.getElementById('modalGallicaLink');
    const modalHDLink = document.getElementById('modalHDLink');
    const pageCounter = document.getElementById('pageCounter');

    // Affichage de la modale
    if (modal) modal.classList.remove('hidden');

    // Mise à jour des métadonnées
    if (modalTitle) modalTitle.textContent = item.title || 'Sans titre';
    if (modalCreator) modalCreator.textContent = item.creator || 'Inconnu';
    if (modalDate) modalDate.textContent = item.date || 'Non spécifié';
    if (modalType) modalType.textContent = item.type || 'Non spécifié';
    if (modalSource) modalSource.textContent = item.source || 'Bibliothèque nationale de France';
    if (modalCote) modalCote.textContent = item.cote || 'Non spécifié';
    if (modalCounter) modalCounter.textContent = `${itemIndex + 1} / ${state.items.length}`;
    if (modalGallicaLink) modalGallicaLink.href = item.gallicaPageUrl || '#';

    // Affichage de la première page
    updateModalImage();

    // Mise à jour de l'état des boutons de navigation entre résultats
    updateResultNavigationButtons();

    // Mise à jour du compteur de pages
    if (pageCounter && item.pageCount) {
        pageCounter.textContent = `Page ${state.currentPage} / ${item.pageCount}`;
    }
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
    const prevPageBtn = document.getElementById('prevPageBtn');
    const nextPageBtn = document.getElementById('nextPageBtn');
    const pageCounter = document.getElementById('pageCounter');

    // Affichage du loader
    if (modalImageLoader) modalImageLoader.classList.remove('hidden');
    if (modalImage) modalImage.classList.add('opacity-0');

    // Construction de l'URL de l'image
    let imageUrl = item.thumbnailUrl;
    let hdUrl = item.thumbnailUrl;

    if (item.pageUris && item.pageUris[state.currentPage - 1]) {
        const pageData = item.pageUris[state.currentPage - 1];
        if (pageData.serviceBase) {
            imageUrl = `${pageData.serviceBase}/full/800,/0/default.jpg`;
            hdUrl = `${pageData.serviceBase}/full/full/0/default.jpg`;
        }
    }

    if (modalImage) {
        // Gestion du chargement de l'image
        const img = new Image();
        img.onload = () => {
            modalImage.src = imageUrl;
            modalImage.alt = `${item.title} - Page ${state.currentPage}`;
            modalImage.classList.remove('opacity-0');
            if (modalImageLoader) modalImageLoader.classList.add('hidden');
        };
        img.onerror = () => {
            console.error('Failed to load image:', imageUrl);
            // Tentative avec l'URL de thumbnail en fallback
            modalImage.src = item.thumbnailUrl;
            modalImage.alt = `${item.title} - Page ${state.currentPage}`;
            modalImage.classList.remove('opacity-0');
            if (modalImageLoader) modalImageLoader.classList.add('hidden');
        };
        img.src = imageUrl;
    }

    if (modalHDLink) modalHDLink.href = hdUrl;

    // Gestion des boutons de navigation
    if (prevPageBtn) {
        prevPageBtn.disabled = state.currentPage <= 1;
    }
    if (nextPageBtn) {
        nextPageBtn.disabled = state.currentPage >= (item.pageCount || 1);
    }

    // Mise à jour du compteur
    if (pageCounter) {
        pageCounter.textContent = `Page ${state.currentPage} / ${item.pageCount || 1}`;
    }
}

/**
 * Ferme la modale.
 */
function closeModal() {
    const modal = document.getElementById('imageModal');
    if (modal) modal.classList.add('hidden');
    state.activeItem = null;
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

    // Mise à jour des boutons
    updateResultNavigationButtons();
}

/**
 * Met à jour l'état des boutons de navigation entre résultats.
 */
function updateResultNavigationButtons() {
    const prevBtn = document.getElementById('prevResultBtn');
    const nextBtn = document.getElementById('nextResultBtn');

    if (prevBtn) {
        prevBtn.disabled = state.currentIndex <= 0;
    }
    if (nextBtn) {
        nextBtn.disabled = state.currentIndex >= state.items.length - 1;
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

// Initialisation des event listeners
document.addEventListener('DOMContentLoaded', () => {
    // Écouter les touches clavier pour la navigation
    document.addEventListener('keydown', handleModalKeyboard);
});

// Export to window pour l'accès depuis le HTML (onclick)
window.initNewSearch = initNewSearch;
window.handleEnter = handleEnter;
window.openImageModal = openImageModal;
window.closeModal = closeModal;
window.handlePageNavigation = handlePageNavigation;
window.handleButtonNavigation = handleButtonNavigation;
window.navigateResult = navigateResult;
window.copyCurrentArk = copyCurrentArk;
window.handleClickOutside = handleClickOutside;
