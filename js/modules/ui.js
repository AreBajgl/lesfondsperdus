/**
 * Vide la grille de résultats et réinitialise ses classes.
 */
export function clearResults() {
    const grid = document.getElementById('resultsGrid');
    if (grid) {
        grid.innerHTML = '';
        grid.className = ''; // Reset classes
    }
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

    // Configuration de la grille en mode masonry
    grid.className = 'masonry-grid';

    items.forEach((item, localIndex) => {
        const globalIndex = startIndex + localIndex;
        const card = document.createElement('div');
        // Style de la carte : fond sombre, bordure subtile, ombre au survol
        card.className = 'masonry-item bg-[#18181b] rounded-lg overflow-hidden shadow-lg border border-[#27272a]';

        // Badge pour le nombre de pages (si > 1)
        const pageCountBadge = item.pageCount && item.pageCount > 1
            ? `<div class="page-count-badge"><i class="fas fa-images"></i> ${item.pageCount}</div>`
            : '';

        // Injection du HTML de la carte - UNIQUEMENT L'IMAGE
        // On n'utilise PAS aspect-ratio pour permettre la hauteur naturelle
        card.innerHTML = `
            <div class="relative overflow-hidden bg-gray-800">
                ${pageCountBadge}
                <img src="${item.thumbnailUrl}" alt="${item.title}" 
                     class="w-full h-auto object-cover transition-transform duration-500"
                     loading="lazy">
            </div>
        `;

        // Ajout de l'événement de clic pour ouvrir la modale avec le BON index
        card.addEventListener('click', () => {
            openModal(globalIndex);
        });

        grid.appendChild(card);
    });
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
