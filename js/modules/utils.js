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
    const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);

    const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    async function fetchAndParse(requestUrl, label, maxRetries = 0) {
        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                const response = await fetch(requestUrl, { mode: 'cors' });

                if (response.ok) {
                    console.debug(`[fetch] Using ${label}`);
                    return await parseResponse(response);
                }

                if (response.status === 404) {
                    return null;
                }

                if (RETRYABLE_STATUS.has(response.status) && attempt < maxRetries) {
                    const delayMs = 300 * (attempt + 1);
                    await sleep(delayMs);
                    continue;
                }

                const httpError = new Error(`${label} returned HTTP ${response.status}`);
                httpError.status = response.status;
                throw httpError;
            } catch (e) {
                if (attempt < maxRetries) {
                    const delayMs = 300 * (attempt + 1);
                    await sleep(delayMs);
                    continue;
                }
                throw e;
            }
        }

        return null;
    }

    function shouldTryVercelProxy() {
        if (typeof window === 'undefined' || !window.location) return true;
        const host = String(window.location.hostname || '').toLowerCase();
        return host.endsWith('vercel.app') || host.endsWith('now.sh');
    }

    function shouldUsePublicCorsProxies() {
        try {
            if (typeof window === 'undefined' || !window.location) return false;
            const params = new URLSearchParams(window.location.search || '');
            return params.get('publicProxy') === '1';
        } catch {
            return false;
        }
    }
    
    const isGallicaIiifManifest = /https:\/\/gallica\.bnf\.fr\/iiif\/.*\/manifest\.json/i.test(url);
    let localProxyStatus = null;

    // Strategy 1: Try local proxy first (development mode with Python server)
    try {
        const localProxyUrl = `/proxy/${encodedUrl}`;
        const localResult = await fetchAndParse(localProxyUrl, 'local proxy', 0);
        if (localResult !== null) return localResult;
    } catch (e) {
        localProxyStatus = e && typeof e.status === 'number' ? e.status : null;
        console.debug('[fetch] Local proxy unavailable:', e.message);
    }

    // Strategy 2: Try Vercel API proxy (production mode)
    if (shouldTryVercelProxy()) {
        try {
            const vercelProxyUrl = `/api/proxy?url=${encodedUrl}`;
            const vercelResult = await fetchAndParse(vercelProxyUrl, 'Vercel API proxy', 1);
            if (vercelResult !== null) {
                return vercelResult;
            }
        } catch (e) {
            console.debug('[fetch] Vercel API proxy unavailable:', e.message);
        }
    }

    // Strategy 3: Try direct fetch (may work if API supports CORS)
    if (isGallicaIiifManifest && localProxyStatus === 429) {
        const error = new Error(`Failed to fetch ${url}: local proxy returned HTTP 429`);
        console.error('[fetch]', error.message);
        throw error;
    }

    try {
        const response = await fetch(url, { mode: 'cors' });
        if (response.ok) {
            console.debug('[fetch] Direct fetch succeeded (CORS allowed)');
            return await parseResponse(response);
        }
        if (RETRYABLE_STATUS.has(response.status)) {
            throw new Error(`Direct fetch returned HTTP ${response.status}`);
        }
    } catch (e) {
        console.debug('[fetch] Direct fetch blocked by CORS');
    }

    // Strategy 4: Try public CORS proxy services as last resort
    if (shouldUsePublicCorsProxies()) {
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
