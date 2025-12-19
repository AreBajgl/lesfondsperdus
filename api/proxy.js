/**
 * Vercel Serverless Function: CORS Proxy
 * 
 * Endpoint proxy pour contourner les restrictions CORS en production.
 * Usage: /api/proxy?url=<encoded-url>
 */

module.exports = async (req, res) => {
    // Headers CORS pour toutes les réponses
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    // Gestion du preflight CORS
    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    // Accepte uniquement les requêtes GET
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }

    // Récupération de l'URL cible depuis les paramètres
    const { url, ...queryRest } = req.query;

    if (!url) {
        res.status(400).json({ error: 'Missing url parameter' });
        return;
    }

    // Recomposition de l'URL avec les paramètres de query string additionnels
    const searchParams = new URLSearchParams(queryRest);
    const finalUrl = searchParams.size
        ? `${url}${url.includes('?') ? '&' : '?'}${searchParams.toString()}`
        : url;

    // Validation de l'URL
    if (!finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
        res.status(400).json({ error: 'Invalid URL (must be http:// or https://)' });
        return;
    }

    try {
        console.log(`[Proxy] Fetching: ${finalUrl.substring(0, 100)}...`);

        // Requête vers l'URL cible avec User-Agent
        const response = await fetch(finalUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(30000), // Timeout 30s
        });

        const contentType = response.headers.get('content-type');
        const data = await response.text();

        console.log(`[Proxy] Response: ${response.status}, ${data.length} bytes`);

        // Définition des headers de réponse
        res.setHeader('Content-Type', contentType || 'text/plain');

        if (response.headers.has('cache-control')) {
            res.setHeader('Cache-Control', response.headers.get('cache-control'));
        }

        res.status(response.status).send(data);
    } catch (error) {
        console.error('[Proxy Error]', error.message);

        if (error.name === 'AbortError') {
            res.status(504).json({ error: 'Request timeout' });
        } else if (error instanceof TypeError) {
            res.status(502).json({ error: `Bad gateway: ${error.message}` });
        } else {
            res.status(500).json({ error: `Proxy error: ${error.message}` });
        }
    }
};
