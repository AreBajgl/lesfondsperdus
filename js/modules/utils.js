/**
 * Extrait et normalise la valeur d'un champ IIIF.
 * Le format IIIF peut être très variable (v2, v3, Presentation API).
 * Cette fonction tente de gérer les cas les plus courants :
 * - Chaîne simple
 * - Objet avec clés de langue (ex: { "fr": ["valeur"] })
 * - Tableau d'objets avec @value (ex: [{ "@value": "valeur" }])
 * 
 * @param {string|object|Array} field - Le champ à parser.
 * @returns {string} La valeur extraite ou une chaîne vide.
 */
export function extractIIIFValue(field) {
    if (!field) return '';

    // Cas 1: Chaîne simple
    if (typeof field === 'string') return field.replace(/<br\s*\/?>/gi, ' ');

    // Cas 2: Objet (IIIF v3 souvent)
    if (typeof field === 'object' && !Array.isArray(field)) {
        // IIIF v3 structure { "fr": ["value"] }
        // On prend la première valeur disponible, peu importe la langue pour l'instant
        const values = Object.values(field);
        if (values.length > 0 && Array.isArray(values[0])) {
            return values[0][0].replace(/<br\s*\/?>/gi, ' ');
        }
    }

    // Cas 3: Tableau (IIIF v2/v3)
    if (Array.isArray(field) && field.length > 0) {
        // IIIF v2/v3 array [{ "@value": "value" }]
        const val = field[0]['@value'] || field[0].value || field[0];

        // Récursion si la valeur extraite est encore un objet/tableau
        if (typeof val === 'string') return val.replace(/<br\s*\/?>/gi, ' ');
        if (typeof val === 'object') return extractIIIFValue(val);
    }

    return '';
}

/**
 * Effectue une requête HTTP avec fallback pour CORS.
 * Essaie d'abord le proxy local (dev), puis le proxy Vercel API (prod).
 * 
 * Stratégie :
 * 1. Proxy local (dev) : /proxy/<url>
 * 2. Proxy API Vercel (prod) : /api/proxy?url=<encoded-url>
 * 3. Direct fetch (pour les APIs CORS-friendly)
 * 4. Public CORS proxies (dernier recours)
 * 
 * @param {string} url - L'URL cible à récupérer.
 * @returns {Promise<any>} La réponse parsée (JSON ou texte).
 * @throws {Error} Si la requête échoue.
 */
export async function fetchWithFallback(url) {
    const encodedUrl = encodeURIComponent(url);
    
    // Strategy 1: Try local proxy first (development mode with Python server)
    try {
        const localProxyUrl = `/proxy/${encodedUrl}`;
        const response = await fetch(localProxyUrl, { mode: 'cors' });
        if (response.ok && response.status !== 404) {
            console.debug('[fetch] Using local proxy');
            return await parseResponse(response);
        }
    } catch (e) {
        console.debug('[fetch] Local proxy unavailable');
    }

    // Strategy 2: Try Vercel API proxy (production mode)
    try {
        const vercelProxyUrl = `/api/proxy?url=${encodedUrl}`;
        const response = await fetch(vercelProxyUrl, { mode: 'cors' });
        if (response.ok) {
            console.debug('[fetch] Using Vercel API proxy');
            return await parseResponse(response);
        }
    } catch (e) {
        console.debug('[fetch] Vercel API proxy unavailable:', e.message);
    }

    // Strategy 3: Try direct fetch (may work if API supports CORS)
    try {
        const response = await fetch(url, { mode: 'cors' });
        if (response.ok) {
            console.debug('[fetch] Direct fetch succeeded (CORS allowed)');
            return await parseResponse(response);
        }
    } catch (e) {
        console.debug('[fetch] Direct fetch blocked by CORS');
    }

    // Strategy 4: Try public CORS proxy services as last resort
    const corsProxies = [
        `https://cors-anywhere.herokuapp.com/${url}`,
        `https://api.allorigins.win/get?url=${encodedUrl}`,
    ];

    for (const corsProxyUrl of corsProxies) {
        try {
            console.debug(`[fetch] Attempting public CORS proxy: ${corsProxyUrl.split('/')[2]}`);
            const response = await fetch(corsProxyUrl, { mode: 'cors' });
            if (response.ok) {
                console.debug('[fetch] Using public CORS proxy');
                
                // allorigins.win wraps response in { contents: "..." }
                if (corsProxyUrl.includes('allorigins')) {
                    const data = await response.json();
                    if (data.contents) {
                        try {
                            return JSON.parse(data.contents);
                        } catch {
                            return data.contents;
                        }
                    }
                }
                
                return await parseResponse(response);
            }
        } catch (e) {
            console.debug(`[fetch] CORS proxy failed: ${e.message}`);
            continue;
        }
    }

    // All strategies failed
    const error = new Error(`Failed to fetch ${url}: All proxy strategies exhausted`);
    console.error('[fetch]', error.message);
    throw error;
}

/**
 * Helper: parse response as JSON or text based on Content-Type
 */
async function parseResponse(response) {
    const contentType = response.headers.get("content-type");

    // Détection automatique du JSON
    if (contentType && (contentType.includes("application/json") || contentType.includes("application/ld+json"))) {
        return await response.json();
    }

    const text = await response.text();

    // Fallback : On essaie quand même de parser en JSON
    // (Gallica envoie parfois des headers incorrects ou on a raté un cas)
    try {
        return JSON.parse(text);
    } catch (e) {
        return text;
    }
}

/**
 * Crée une fonction debounced qui retarde l'exécution jusqu'à ce que
 * l'utilisateur arrête d'appeler la fonction pendant un délai donné.
 * Utile pour limiter les appels API pendant la frappe.
 * 
 * @param {Function} func - La fonction à debouncer
 * @param {number} delay - Le délai en millisecondes
 * @returns {Function} La fonction debouncée
 */
export function debounce(func, delay) {
    let timeoutId;
    return function(...args) {
        clearTimeout(timeoutId);
        timeoutId = setTimeout(() => func.apply(this, args), delay);
    };
}
