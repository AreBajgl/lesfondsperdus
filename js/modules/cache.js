/**
 * Module de gestion du cache localStorage pour Les Fonds Perdus
 * Stocke les résultats SRU et les manifests IIIF avec expiration automatique
 */

const CACHE_VERSION = '1.0';
const CACHE_PREFIX = 'les-fonds-perdus_';
const DEFAULT_TTL = 24 * 60 * 60 * 1000; // 24 heures en millisecondes
const MAX_CACHE_SIZE = 5 * 1024 * 1024; // 5 MB max (localStorage limit ~10MB)

// Types de cache
const CACHE_TYPES = {
    SRU_RESULTS: 'sru_results',
    IIIF_MANIFEST: 'iiif_manifest',
    SEARCH_METADATA: 'search_meta'
};

/**
 * Génère une clé de cache unique
 * @param {string} type - Type de cache (SRU_RESULTS, IIIF_MANIFEST, etc.)
 * @param {string} identifier - Identifiant unique (query, ARK, etc.)
 * @returns {string}
 */
function getCacheKey(type, identifier) {
    return `${CACHE_PREFIX}${type}_${identifier}`;
}

/**
 * Vérifie si localStorage est disponible et fonctionnel
 * @returns {boolean}
 */
function isLocalStorageAvailable() {
    try {
        const test = '__storage_test__';
        localStorage.setItem(test, test);
        localStorage.removeItem(test);
        return true;
    } catch (e) {
        console.warn('[Cache] localStorage not available:', e.message);
        return false;
    }
}

/**
 * Obtient la taille totale du cache en bytes
 * @returns {number}
 */
function getCacheSize() {
    if (!isLocalStorageAvailable()) return 0;
    
    let totalSize = 0;
    for (let key in localStorage) {
        if (key.startsWith(CACHE_PREFIX)) {
            totalSize += localStorage[key].length + key.length;
        }
    }
    return totalSize;
}

/**
 * Supprime les entrées de cache les plus anciennes
 * @param {number} targetSize - Taille cible à libérer en bytes
 */
function evictOldestEntries(targetSize = 1024 * 1024) {
    if (!isLocalStorageAvailable()) return;
    
    const entries = [];
    
    // Collecter toutes les entrées avec leur timestamp
    for (let key in localStorage) {
        if (key.startsWith(CACHE_PREFIX)) {
            try {
                const data = JSON.parse(localStorage[key]);
                entries.push({
                    key,
                    timestamp: data.timestamp || 0,
                    size: localStorage[key].length + key.length
                });
            } catch (e) {
                // Entrée corrompue, on la supprime
                localStorage.removeItem(key);
            }
        }
    }
    
    // Trier par timestamp (plus ancien d'abord)
    entries.sort((a, b) => a.timestamp - b.timestamp);
    
    // Supprimer jusqu'à atteindre la taille cible
    let freedSize = 0;
    for (const entry of entries) {
        if (freedSize >= targetSize) break;
        localStorage.removeItem(entry.key);
        freedSize += entry.size;
        console.log(`[Cache] Evicted: ${entry.key} (${(entry.size / 1024).toFixed(2)} KB)`);
    }
}

/**
 * Stocke une valeur dans le cache avec TTL
 * @param {string} type - Type de cache
 * @param {string} identifier - Identifiant unique
 * @param {*} data - Données à stocker
 * @param {number} ttl - Time to live en millisecondes (optionnel)
 * @returns {boolean} - True si stockage réussi
 */
export function set(type, identifier, data, ttl = DEFAULT_TTL) {
    if (!isLocalStorageAvailable()) return false;
    
    const key = getCacheKey(type, identifier);
    const entry = {
        version: CACHE_VERSION,
        type,
        identifier,
        data,
        timestamp: Date.now(),
        expiresAt: Date.now() + ttl
    };
    
    try {
        const serialized = JSON.stringify(entry);
        const entrySize = serialized.length + key.length;
        
        // Vérifier si on dépasse la limite de cache
        if (getCacheSize() + entrySize > MAX_CACHE_SIZE) {
            console.log('[Cache] Size limit reached, evicting old entries...');
            evictOldestEntries(entrySize * 2); // Libérer 2x la taille nécessaire
        }
        
        localStorage.setItem(key, serialized);
        console.log(`[Cache] Stored: ${type}/${identifier} (${(entrySize / 1024).toFixed(2)} KB, TTL: ${(ttl / 1000 / 60).toFixed(0)}min)`);
        return true;
    } catch (e) {
        console.error('[Cache] Failed to store:', e.message);
        // Si quota exceeded, essayer de faire de la place
        if (e.name === 'QuotaExceededError') {
            evictOldestEntries(2 * 1024 * 1024); // Libérer 2MB
            try {
                localStorage.setItem(key, JSON.stringify(entry));
                return true;
            } catch (e2) {
                console.error('[Cache] Failed again after eviction:', e2.message);
            }
        }
        return false;
    }
}

/**
 * Récupère une valeur du cache
 * @param {string} type - Type de cache
 * @param {string} identifier - Identifiant unique
 * @returns {*|null} - Données du cache ou null si inexistant/expiré
 */
export function get(type, identifier) {
    if (!isLocalStorageAvailable()) return null;
    
    const key = getCacheKey(type, identifier);
    
    try {
        const item = localStorage.getItem(key);
        if (!item) return null;
        
        const entry = JSON.parse(item);
        
        // Vérifier la version
        if (entry.version !== CACHE_VERSION) {
            console.log(`[Cache] Version mismatch for ${key}, removing...`);
            localStorage.removeItem(key);
            return null;
        }
        
        // Vérifier l'expiration
        if (Date.now() > entry.expiresAt) {
            console.log(`[Cache] Expired: ${type}/${identifier}`);
            localStorage.removeItem(key);
            return null;
        }
        
        console.log(`[Cache] Hit: ${type}/${identifier} (age: ${((Date.now() - entry.timestamp) / 1000 / 60).toFixed(1)}min)`);
        return entry.data;
    } catch (e) {
        console.error('[Cache] Failed to retrieve:', e.message);
        localStorage.removeItem(key);
        return null;
    }
}

/**
 * Vérifie si une entrée existe et est valide dans le cache
 * @param {string} type - Type de cache
 * @param {string} identifier - Identifiant unique
 * @returns {boolean}
 */
export function has(type, identifier) {
    return get(type, identifier) !== null;
}

/**
 * Supprime une entrée spécifique du cache
 * @param {string} type - Type de cache
 * @param {string} identifier - Identifiant unique
 */
export function remove(type, identifier) {
    if (!isLocalStorageAvailable()) return;
    
    const key = getCacheKey(type, identifier);
    localStorage.removeItem(key);
    console.log(`[Cache] Removed: ${type}/${identifier}`);
}

/**
 * Vide tout le cache de l'application
 */
export function clear() {
    if (!isLocalStorageAvailable()) return;
    
    let count = 0;
    const keys = [];
    
    for (let key in localStorage) {
        if (key.startsWith(CACHE_PREFIX)) {
            keys.push(key);
        }
    }
    
    keys.forEach(key => {
        localStorage.removeItem(key);
        count++;
    });
    
    console.log(`[Cache] Cleared ${count} entries`);
}

/**
 * Nettoie les entrées expirées du cache
 * @returns {number} - Nombre d'entrées supprimées
 */
export function cleanup() {
    if (!isLocalStorageAvailable()) return 0;
    
    let count = 0;
    const now = Date.now();
    const keys = [];
    
    for (let key in localStorage) {
        if (key.startsWith(CACHE_PREFIX)) {
            try {
                const entry = JSON.parse(localStorage[key]);
                if (now > entry.expiresAt || entry.version !== CACHE_VERSION) {
                    keys.push(key);
                }
            } catch (e) {
                // Entrée corrompue
                keys.push(key);
            }
        }
    }
    
    keys.forEach(key => {
        localStorage.removeItem(key);
        count++;
    });
    
    if (count > 0) {
        console.log(`[Cache] Cleaned up ${count} expired/invalid entries`);
    }
    
    return count;
}

/**
 * Obtient des statistiques sur le cache
 * @returns {Object}
 */
export function getStats() {
    if (!isLocalStorageAvailable()) {
        return { available: false };
    }
    
    let totalEntries = 0;
    let totalSize = 0;
    let sruResults = 0;
    let iiifManifests = 0;
    let expiredEntries = 0;
    const now = Date.now();
    
    for (let key in localStorage) {
        if (key.startsWith(CACHE_PREFIX)) {
            totalEntries++;
            totalSize += localStorage[key].length + key.length;
            
            try {
                const entry = JSON.parse(localStorage[key]);
                if (entry.type === CACHE_TYPES.SRU_RESULTS) sruResults++;
                if (entry.type === CACHE_TYPES.IIIF_MANIFEST) iiifManifests++;
                if (now > entry.expiresAt) expiredEntries++;
            } catch (e) {
                // Ignorer les entrées corrompues
            }
        }
    }
    
    return {
        available: true,
        totalEntries,
        totalSize,
        totalSizeMB: (totalSize / 1024 / 1024).toFixed(2),
        maxSizeMB: (MAX_CACHE_SIZE / 1024 / 1024).toFixed(2),
        usagePercent: ((totalSize / MAX_CACHE_SIZE) * 100).toFixed(1),
        sruResults,
        iiifManifests,
        expiredEntries
    };
}

// Export des types de cache pour utilisation externe
export { CACHE_TYPES };

// Nettoyage automatique au chargement du module
if (typeof window !== 'undefined') {
    cleanup();
    console.log('[Cache] Module initialized, stats:', getStats());
}
