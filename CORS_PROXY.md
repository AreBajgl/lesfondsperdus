# CORS Proxy Strategy

## Problem
Gallica SRU API (`gallica.bnf.fr`) does not support CORS headers, blocking direct browser requests.

## Solution

### Development Mode
Uses local Python proxy server:
- **Local:** `python server.py` (port 8000)
- **Route:** `/proxy/<encoded-url>`
- **CORS:** Adds `Access-Control-Allow-Origin: *` header

### Production Mode (Vercel)
Uses serverless Node.js proxy function:
- **API:** `api/proxy.js` (Vercel auto-deploys)
- **Route:** `/api/proxy?url=<encoded-url>`
- **CORS:** Adds `Access-Control-Allow-Origin: *` header
- **Timeout:** 30 seconds per request
- **Rate Limit:** Governed by Vercel function limits

### Fallback Strategy
`fetchWithFallback()` in `js/modules/utils.js` tries in order:

1. **Local proxy** → `/proxy/<url>` (dev)
2. **Vercel API proxy** → `/api/proxy?url=<url>` (prod)
3. **Direct fetch** → Direct CORS (if supported)
4. **Public CORS proxies** → cors-anywhere, allorigins (last resort)

## Deployment

### Local Development
```bash
npm run watch:css  # Watch & compile CSS
python server.py   # Start proxy on http://localhost:8000
```

### Production (Vercel)
```bash
git push origin V1.3
# Vercel auto-detects api/proxy.js and deploys it
```

## Security Notes
- Proxy forwards User-Agent to avoid blocking by Gallica
- Whitelisting could be added to `api/proxy.js` to restrict target URLs
- Production URL should be allowlisted to prevent abuse
