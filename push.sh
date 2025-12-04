#!/bin/bash
set -e
cd /workspaces/gallisearch

# Show current status
echo "=== GIT STATUS ==="
git status

echo ""
echo "=== STAGING CHANGES ==="
git add -A

echo ""
echo "=== COMMITTING ==="
git commit -m "fix: production deployment - remove Tailwind CDN, fix dead code, add proxy fallback

- Removed Tailwind CDN script (cdn.tailwindcss.com should not be used in production)
- Added compiled CSS (style.min.css) for production usage
- Fixed unreachable code after return statement in main.js
- Enhanced fetchWithFallback() to handle missing proxy (dev) and direct CORS (prod)
- Switched to minified CSS for better performance in production"

echo ""
echo "=== PUSHING V1.3 ==="
git push origin V1.3 -u

echo ""
echo "=== COMPLETE ==="
