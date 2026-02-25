// Module de gestion des favoris
// Permet de sauvegarder et gérer une collection personnelle d'items

const STORAGE_KEY = 'lesfondsperdus_favorites';
const MAX_FAVORITES = 500;

/**
 * Récupère tous les favoris depuis le localStorage
 * @returns {Array} Liste des items favoris
 */
export function getAllFavorites() {
    try {
        const data = localStorage.getItem(STORAGE_KEY);
        if (!data) return [];
        
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) return parsed;

        // Compat rétro: anciennes versions pouvaient stocker sous forme d'objet
        // { favorites: [...] } ou { items: [...] }
        if (parsed && typeof parsed === 'object') {
            if (Array.isArray(parsed.favorites)) return parsed.favorites;
            if (Array.isArray(parsed.items)) return parsed.items;
        }

        return [];
    } catch (err) {
        console.error('[Favorites] Error loading favorites:', err);
        return [];
    }
}

/**
 * Sauvegarde la liste des favoris dans le localStorage
 * @param {Array} favorites - Liste des favoris
 */
function saveFavorites(favorites) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(favorites));
    } catch (err) {
        console.error('[Favorites] Error saving favorites:', err);
    }
}

/**
 * Vérifie si un item est dans les favoris
 * @param {string} arkId - L'identifiant ARK de l'item
 * @returns {boolean}
 */
export function isFavorite(arkId) {
    const favorites = getAllFavorites();
    return favorites.some(fav => fav.arkId === arkId);
}

/**
 * Ajoute un item aux favoris
 * @param {Object} item - L'item à ajouter
 * @returns {boolean} True si ajouté avec succès
 */
export function addFavorite(item) {
    if (!item || !item.arkId) {
        console.warn('[Favorites] Cannot add invalid item');
        return false;
    }
    
    const favorites = getAllFavorites();
    
    // Vérifier si déjà présent
    if (favorites.some(fav => fav.arkId === item.arkId)) {
        console.log('[Favorites] Item already in favorites');
        return false;
    }
    
    // Limiter le nombre de favoris
    if (favorites.length >= MAX_FAVORITES) {
        console.warn('[Favorites] Maximum number of favorites reached');
        return false;
    }
    
    // Créer une copie légère de l'item avec les données essentielles
    const favoriteItem = {
        arkId: item.arkId,
        title: item.title || '',
        creator: item.creator || '',
        date: item.date || '',
        type: item.type || '',
        subject: item.subject || '',
        thumbnailUrl: item.thumbnailUrl || '',
        addedAt: new Date().toISOString()
    };
    
    favorites.unshift(favoriteItem); // Ajouter au début
    saveFavorites(favorites);
    
    console.log('[Favorites] Added to favorites:', item.arkId);
    return true;
}

/**
 * Retire un item des favoris
 * @param {string} arkId - L'identifiant ARK de l'item à retirer
 * @returns {boolean} True si retiré avec succès
 */
export function removeFavorite(arkId) {
    const favorites = getAllFavorites();
    const initialLength = favorites.length;
    
    const filtered = favorites.filter(fav => fav.arkId !== arkId);
    
    if (filtered.length === initialLength) {
        console.log('[Favorites] Item not found in favorites');
        return false;
    }
    
    saveFavorites(filtered);
    console.log('[Favorites] Removed from favorites:', arkId);
    return true;
}

/**
 * Toggle le statut favori d'un item
 * @param {Object} item - L'item à toggle
 * @returns {boolean} True si maintenant dans les favoris, false sinon
 */
export function toggleFavorite(item) {
    if (!item || !item.arkId) return false;
    
    if (isFavorite(item.arkId)) {
        removeFavorite(item.arkId);
        return false;
    } else {
        addFavorite(item);
        return true;
    }
}

/**
 * Compte le nombre de favoris
 * @returns {number}
 */
export function getFavoritesCount() {
    return getAllFavorites().length;
}

/**
 * Vide tous les favoris
 */
export function clearAllFavorites() {
    saveFavorites([]);
    console.log('[Favorites] All favorites cleared');
}

/**
 * Exporte les favoris en JSON
 * @returns {string} JSON string des favoris
 */
export function exportFavorites() {
    const favorites = getAllFavorites();
    return JSON.stringify(favorites, null, 2);
}

/**
 * Importe des favoris depuis JSON
 * @param {string} jsonString - JSON des favoris à importer
 * @returns {boolean} True si succès
 */
export function importFavorites(jsonString) {
    try {
        const imported = JSON.parse(jsonString);
        if (!Array.isArray(imported)) {
            throw new Error('Invalid format');
        }
        
        saveFavorites(imported);
        console.log('[Favorites] Imported', imported.length, 'favorites');
        return true;
    } catch (err) {
        console.error('[Favorites] Error importing favorites:', err);
        return false;
    }
}
