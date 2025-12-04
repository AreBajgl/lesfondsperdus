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
 * Essaie d'abord le proxy local (dev), puis CORS direct (prod).
 * Tente de parser la réponse en JSON si le header Content-Type le suggère,
 * sinon renvoie le texte brut (ou tente un parse JSON en fallback).
 * 
 * @param {string} url - L'URL cible à récupérer.
 * @returns {Promise<any>} La réponse parsée (JSON ou texte).
 * @throws {Error} Si la requête échoue.
 */
export async function fetchWithFallback(url) {
    // Strategy: Try local proxy first (for dev), then direct fetch (for prod/cors)
    const encodedUrl = encodeURIComponent(url);
    const proxyUrl = `/proxy/${encodedUrl}`;

    // Try proxy first (local development)
    try {
        const response = await fetch(proxyUrl);
        if (response.ok) {
            return await parseResponse(response);
        }
    } catch (e) {
        // Proxy not available (prod), continue to direct fetch
        console.debug('Proxy not available, trying direct fetch:', url);
    }

    // Fallback: Direct fetch (production with CORS or public APIs)
    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Fetch failed with status ${response.status}`);
        return await parseResponse(response);
    } catch (error) {
        console.error(`Erreur fetch (proxy + direct):`, error);
        throw error;
    }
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
