/**
 * Vercel Serverless Function: CORS Proxy
 * 
 * This endpoint acts as a CORS proxy for production deployments.
 * Usage: /api/proxy?url=<encoded-url>
 * 
 * Example:
 * GET /api/proxy?url=https%3A%2F%2Fgallica.bnf.fr%2FSRU%3Foperation%3DsearchRetrieve...
 */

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
