/**
 * Vercel Serverless Function: CORS Proxy
 * 
 * This endpoint acts as a CORS proxy for production deployments.
 * Usage: /api/proxy?url=<encoded-url>
 * 
 * Example:
 * GET /api/proxy?url=https%3A%2F%2Fgallica.bnf.fr%2FSRU%3Foperation%3DsearchRetrieve...
 */

const MANIFEST_CACHE_TTL_MS = 60 * 60 * 1000;
const MANIFEST_STALE_WINDOW_MS = 24 * 60 * 60 * 1000;
const manifestCache = new Map();

function isManifestUrl(url) {
    const normalized = String(url || '').toLowerCase();
    return normalized.includes('/iiif/') && normalized.endsWith('/manifest.json');
}

function getManifestCache(url, allowStale = false) {
    const entry = manifestCache.get(url);
    if (!entry) return null;

    const now = Date.now();
    if (entry.expiresAt > now) return { entry, state: 'HIT' };
    if (allowStale && entry.staleUntil > now) return { entry, state: 'STALE' };
    return null;
}

function setManifestCache(url, response) {
    if (response.status !== 200) return;

    manifestCache.set(url, {
        status: response.status,
        data: response.data,
        contentType: response.contentType,
        expiresAt: Date.now() + MANIFEST_CACHE_TTL_MS,
        staleUntil: Date.now() + MANIFEST_STALE_WINDOW_MS,
    });
}

module.exports = async (req, res) => {
    // Set CORS headers for all responses
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    // Handle CORS preflight
    if (req.method === 'OPTIONS') {
        res.status(200).end();
        return;
    }

    // Only allow GET requests
    if (req.method !== 'GET') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }

    // Get target URL from query parameter
    const { url, ...queryRest } = req.query;

    if (!url) {
        res.status(400).json({ error: 'Missing url parameter' });
        return;
    }

    // Recompose URL when the base comes from the path rewrite and the query
    // parameters are forwarded separately (e.g., /proxy/<url>?operation=...)
    const searchParams = new URLSearchParams(queryRest);
    const finalUrl = searchParams.size
        ? `${url}${url.includes('?') ? '&' : '?'}${searchParams.toString()}`
        : url;

    // Basic URL validation
    if (!finalUrl.startsWith('http://') && !finalUrl.startsWith('https://')) {
        res.status(400).json({ error: 'Invalid URL (must be http:// or https://)' });
        return;
    }

    const manifestRequest = isManifestUrl(finalUrl);

    if (manifestRequest) {
        const cached = getManifestCache(finalUrl);
        if (cached) {
            res.setHeader('Content-Type', cached.entry.contentType || 'application/json');
            res.setHeader('X-Proxy-Manifest-Cache', cached.state);
            res.status(cached.entry.status).send(cached.entry.data);
            return;
        }
    }

    try {
        console.log(`[Proxy] Fetching: ${finalUrl.substring(0, 100)}...`);

        // Fetch from target URL with User-Agent
        const response = await fetch(finalUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            },
            // Timeout after 30 seconds
            signal: AbortSignal.timeout(30000),
        });

        // Get response body
        const contentType = response.headers.get('content-type');
        const data = await response.text();

        console.log(`[Proxy] Response status: ${response.status}, size: ${data.length} bytes`);

        // Set response headers
        res.setHeader('Content-Type', contentType || 'text/plain');

        // Forward relevant headers from target response
        if (response.headers.has('cache-control')) {
            res.setHeader('cache-control', response.headers.get('cache-control'));
        }

        if (manifestRequest) {
            setManifestCache(finalUrl, {
                status: response.status,
                data,
                contentType: contentType || 'application/json'
            });
        }

        res.status(response.status).send(data);
    } catch (error) {
        console.error('[Proxy Error]', error.message);

        if (manifestRequest) {
            const staleCached = getManifestCache(finalUrl, true);
            if (staleCached) {
                res.setHeader('Content-Type', staleCached.entry.contentType || 'application/json');
                res.setHeader('X-Proxy-Manifest-Cache', staleCached.state);
                res.status(staleCached.entry.status).send(staleCached.entry.data);
                return;
            }
        }

        if (error.name === 'AbortError') {
            res.status(504).json({ error: 'Request timeout' });
        } else if (error instanceof TypeError) {
            res.status(502).json({ error: `Bad gateway: ${error.message}` });
        } else {
            res.status(500).json({ error: `Proxy error: ${error.message}` });
        }
    }
};
