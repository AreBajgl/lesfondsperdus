#!/bin/bash
set -e

cd /workspaces/gallisearch

echo "=== GIT STATUS ==="
git status

echo ""
echo "=== STAGING ALL CHANGES ==="
git add -A

echo ""
echo "=== COMMITTING: CORS Proxy improvements ==="
git commit -m "feat: Add Vercel API proxy for production CORS handling

- Created api/proxy.js: Serverless Node.js function for CORS proxy on Vercel
- Updated fetchWithFallback() with 4-tier strategy:
  1. Local proxy (dev: Python server.py)
  2. Vercel API proxy (prod: /api/proxy?url=...)
  3. Direct CORS fetch
  4. Public CORS proxies (fallback)
- Added CORS_PROXY.md documentation
- Timeout: 30s per request with proper error handling
- Includes User-Agent to avoid blocking by Gallica"

echo ""
echo "=== PUSHING V1.3 ==="
git push origin V1.3

echo ""
echo "=== SUCCESS ==="
