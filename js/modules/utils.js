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
 * Essaie d'abord les proxies applicatifs, puis le direct fetch.
 * 
 * Stratégie :
 * 1. Proxy API (same-origin) : /api/proxy?url=<encoded-url>
 * 2. Proxy local (same-origin) : /proxy/<encoded-url>
 * 3. Proxy local Codespaces (port 8000) : https://<host-8000>/proxy/<encoded-url>
 * 4. Direct fetch (pour les APIs CORS-friendly)
 * 5. Public CORS proxies (dernier recours)
 * 
 * @param {string} url - L'URL cible à récupérer.
 * @returns {Promise<any>} La réponse parsée (JSON ou texte).
 * @throws {Error} Si la requête échoue.
 */
export async function fetchWithFallback(url) {
    const encodedUrl = encodeURIComponent(url);
    const RETRYABLE_STATUS = new Set([429, 502, 503, 504]);

    function isCodespacesHost() {
        try {
            if (typeof window === 'undefined' || !window.location) return false;
            return String(window.location.hostname || '').toLowerCase().endsWith('.app.github.dev');
        } catch {
            return false;
        }
    }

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

    function getCodespacesProxyBaseUrl() {
        try {
            if (typeof window === 'undefined' || !window.location) return null;
            const { protocol, hostname } = window.location;
            const loweredHost = String(hostname || '').toLowerCase();
            if (!loweredHost.endsWith('.app.github.dev')) return null;

            const host8000 = loweredHost.replace(/-\d+(\.app\.github\.dev)$/i, '-8000$1');
            if (host8000 === loweredHost) return null;

            return `${protocol}//${host8000}`;
        } catch {
            return null;
        }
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
    let apiProxyStatus = null;

    // Strategy 1: Try same-origin API proxy first (Vercel + local server.py compatibility)
    try {
        const apiProxyUrl = `/api/proxy?url=${encodedUrl}`;
        const apiProxyResult = await fetchAndParse(apiProxyUrl, 'API proxy', 0);
        if (apiProxyResult !== null) return apiProxyResult;
        apiProxyStatus = 404;
    } catch (e) {
        apiProxyStatus = e && typeof e.status === 'number' ? e.status : null;
        localProxyStatus = apiProxyStatus;
        console.debug('[fetch] API proxy unavailable:', e.message);
    }

    // Strategy 2: Try same-origin local proxy path only when API route is missing or unreachable.
    // If API already returned 429/403, retrying via /proxy usually hits the same upstream and amplifies rate-limit pressure.
    const shouldTryLocalProxyPath = apiProxyStatus === null || apiProxyStatus === 404;
    if (shouldTryLocalProxyPath) {
        try {
            const localProxyUrl = `/proxy/${encodedUrl}`;
            const localResult = await fetchAndParse(localProxyUrl, 'local proxy', 0);
            if (localResult !== null) return localResult;
        } catch (e) {
            localProxyStatus = e && typeof e.status === 'number' ? e.status : localProxyStatus;
            console.debug('[fetch] Local proxy unavailable:', e.message);
        }
    }

    // Strategy 3: Try Codespaces local proxy on port 8000
    const codespacesProxyBaseUrl = getCodespacesProxyBaseUrl();
    const shouldTryCodespacesProxy = shouldTryLocalProxyPath;
    if (codespacesProxyBaseUrl && shouldTryCodespacesProxy) {
        try {
            const codespacesProxyUrl = `${codespacesProxyBaseUrl}/proxy/${encodedUrl}`;
            const codespacesResult = await fetchAndParse(codespacesProxyUrl, 'Codespaces local proxy', 0);
            if (codespacesResult !== null) return codespacesResult;
        } catch (e) {
            localProxyStatus = e && typeof e.status === 'number' ? e.status : localProxyStatus;
            console.debug('[fetch] Codespaces local proxy unavailable:', e.message);
        }
    }

    // Strategy 4: Try direct fetch (may work if API supports CORS)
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

    // Strategy 5: Try public CORS proxy services as last resort
    // In Codespaces static preview (e.g. :5500), local proxy routes may be absent.
    const allowPublicProxyFallback = shouldUsePublicCorsProxies() || (isCodespacesHost() && localProxyStatus === 404);
    if (allowPublicProxyFallback) {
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
    let errorMessage = `Failed to fetch ${url}: All proxy strategies exhausted`;
    if (isCodespacesHost()) {
        errorMessage += '. In Codespaces, run `npm run dev` (server.py) and open the app on port 8000.';
    }
    const error = new Error(errorMessage);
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
