import http.server
import socketserver
import urllib.request
import urllib.parse
import sys
import ssl
import time
import threading

PORT = 8000
MANIFEST_CACHE_TTL_SECONDS = 60 * 60
MANIFEST_STALE_WINDOW_SECONDS = 24 * 60 * 60

_manifest_cache = {}
_manifest_cache_lock = threading.Lock()


def _is_manifest_url(url: str) -> bool:
    try:
        normalized = str(url or '').lower()
        # Extraire la partie path sans les query parameters
        path_only = normalized.split('?')[0]
        return '/iiif/' in path_only and path_only.endswith('/manifest.json')
    except Exception:
        return False


def _normalize_manifest_cache_key(url: str) -> str:
    """
    Normalise l'URL pour le cache en supprimant les paramètres de query.
    Cela permet au ?nocache de contourner le cache intentionnellement.
    """
    return url.split('?')[0]


def _normalize_target_url_for_request(url: str) -> str:
    """
    Normalise une URL potentiellement Unicode en URL ASCII-safe pour urllib.
    - Encode les caractères non ASCII dans path/query/fragment
    - Conserve les parties déjà encodées (%xx)
    """
    parsed = urllib.parse.urlsplit(url)
    if parsed.scheme not in ('http', 'https'):
        raise ValueError("URL cible invalide (doit commencer par http:// ou https://)")

    safe_path = urllib.parse.quote(parsed.path or '', safe='/%:@~!$&\'()*+,;=-._%')
    safe_query = urllib.parse.quote(parsed.query or '', safe='=&%:+,;@()\"-._~!$\'*/')
    safe_fragment = urllib.parse.quote(parsed.fragment or '', safe='=&%:+,;@()\"-._~!$\'*/')

    return urllib.parse.urlunsplit((parsed.scheme, parsed.netloc, safe_path, safe_query, safe_fragment))


def _get_cached_manifest(url: str, allow_stale: bool = False):
    now = time.time()
    cache_key = _normalize_manifest_cache_key(url)
    with _manifest_cache_lock:
        entry = _manifest_cache.get(cache_key)
        if not entry:
            return None

        if entry.get('expires_at', 0) > now:
            return entry, 'HIT'

        if allow_stale and entry.get('stale_until', 0) > now:
            return entry, 'STALE'

        return None


def _store_manifest_cache(url: str, status: int, content: bytes, response_headers):
    if status != 200 or not content:
        return

    now = time.time()
    content_type = response_headers.get('Content-Type') or response_headers.get('content-type') or 'application/json'
    cache_key = _normalize_manifest_cache_key(url)

    with _manifest_cache_lock:
        _manifest_cache[cache_key] = {
            'status': status,
            'content': content,
            'content_type': content_type,
            'expires_at': now + MANIFEST_CACHE_TTL_SECONDS,
            'stale_until': now + MANIFEST_STALE_WINDOW_SECONDS
        }

# Création d'un contexte SSL qui ne vérifie pas les certificats
# C'est nécessaire si l'environnement local a des certificats racines manquants ou périmés
# ATTENTION : Ne pas utiliser en production pour des données sensibles.
ssl_context = ssl.create_default_context()
ssl_context.check_hostname = False
ssl_context.verify_mode = ssl.CERT_NONE

class ProxyHTTPRequestHandler(http.server.SimpleHTTPRequestHandler):
    """
    Un gestionnaire de requêtes HTTP simple qui agit comme un proxy pour contourner les restrictions CORS.
    Il sert également les fichiers statiques locaux.
    """

    def _send_cached_manifest_response(self, cache_entry, cache_state='HIT'):
        self.send_response(cache_entry.get('status', 200))
        self.send_header('Content-Type', cache_entry.get('content_type', 'application/json'))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.send_header('X-Proxy-Manifest-Cache', cache_state)
        content = cache_entry.get('content', b'')
        self.send_header('Content-Length', str(len(content)))
        self.end_headers()
        self.wfile.write(content)

    def do_OPTIONS(self):
        if self.path.startswith('/proxy/') or self.path.startswith('/api/proxy'):
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Content-Type')
            self.end_headers()
            return
        self.send_error(405, "Method Not Allowed")

    def do_GET(self):
        """
        Gère les requêtes GET.
        Si le chemin commence par /proxy/, la requête est relayée vers l'URL cible.
        Sinon, sert les fichiers locaux.
        """
        target_url = None

        # Route locale historique: /proxy/<encoded-url>
        if self.path.startswith('/proxy/'):
            raw_path = self.path[7:]
            target_url = urllib.parse.unquote(raw_path)

        # Route compatible Vercel: /api/proxy?url=<encoded-url>
        elif self.path.startswith('/api/proxy'):
            parsed = urllib.parse.urlparse(self.path)
            params = urllib.parse.parse_qs(parsed.query)
            url_values = params.get('url', [])
            target_url = urllib.parse.unquote(url_values[0]) if url_values else None

        if target_url:
            try:
                # Sécurité basique : Vérifier que l'URL cible est valide (http/https)
                if not target_url.startswith(('http://', 'https://')):
                    raise ValueError("URL cible invalide (doit commencer par http:// ou https://)")

                normalized_target_url = _normalize_target_url_for_request(target_url)

                is_manifest = _is_manifest_url(target_url)
                has_nocache = '?nocache=' in target_url or '&nocache=' in target_url

                # Fast path cache for manifests (sauf si nocache est présent)
                if is_manifest and not has_nocache:
                    cached = _get_cached_manifest(target_url)
                    if cached:
                        cache_entry, cache_state = cached
                        print(f"[Proxy] Manifest cache {cache_state}: {target_url}")
                        self._send_cached_manifest_response(cache_entry, cache_state)
                        return

                print(f"[Proxy] Incoming request for: {target_url}")
                
                # Création de la requête avec un User-Agent pour éviter les blocages (403/404)
                # Certains serveurs (comme Gallica) peuvent bloquer les requêtes sans User-Agent valide.
                req = urllib.request.Request(
                    normalized_target_url,
                    data=None, 
                    headers={
                        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                    }
                )

                # On fait la requête vers le serveur cible (Gallica) en ignorant les erreurs SSL
                with urllib.request.urlopen(req, context=ssl_context) as response:
                    print(f"[Proxy] Response from target: {response.status}")
                    self.send_response(response.status)
                    
                    # On lit le contenu AVANT d'envoyer les headers pour calculer la taille
                    content = response.read()
                    print(f"[Proxy] Forwarding {len(content)} bytes")

                    if is_manifest:
                        _store_manifest_cache(target_url, response.status, content, response.headers)

                    # On copie les headers pertinents
                    # On filtre certains headers hop-by-hop qui ne doivent pas être relayés
                    for header, value in response.headers.items():
                        if header.lower() not in ['transfer-encoding', 'content-encoding', 'content-length', 'connection', 'keep-alive']:
                             self.send_header(header, value)
                    
                    # IMPORTANT : On ajoute les headers CORS pour permettre au JS local d'accéder à la réponse
                    self.send_header('Access-Control-Allow-Origin', '*')
                    self.send_header('Access-Control-Allow-Methods', 'GET, OPTIONS')
                    self.send_header('Access-Control-Allow-Headers', 'Content-Type')
                    
                    # FIX: On envoie le Content-Length correct basé sur le contenu lu
                    self.send_header('Content-Length', str(len(content)))
                    
                    self.end_headers()
                    
                    # On renvoie le contenu
                    self.wfile.write(content)
                    
            except urllib.error.HTTPError as e:
                print(f"[Proxy] HTTP Error from target: {e.code} - {e.reason}")

                if e.code == 429 and _is_manifest_url(target_url):
                    cached_stale = _get_cached_manifest(target_url, allow_stale=True)
                    if cached_stale:
                        cache_entry, cache_state = cached_stale
                        print(f"[Proxy] Manifest cache {cache_state} fallback on 429: {target_url}")
                        self._send_cached_manifest_response(cache_entry, cache_state)
                        return

                self.send_response(e.code)
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(f"Upstream Error: {e.code}".encode('utf-8'))
            except ValueError as e:
                print(f"[Proxy] Validation Error: {str(e)}")
                self.send_error(400, f"Bad Request: {str(e)}")
            except Exception as e:
                print(f"[Proxy] Internal Error: {str(e)}")
                self.send_error(500, f"Proxy Error: {str(e)}")
        else:
            # Comportement par défaut (servir les fichiers locaux)
            super().do_GET()

print(f"Serving at http://localhost:{PORT}")
print("Use /proxy/<url> to fetch external resources")

# Permettre de réutiliser le port rapidement (évite l'erreur 'Address already in use')
socketserver.TCPServer.allow_reuse_address = True

class ThreadingHTTPServer(socketserver.ThreadingTCPServer):
    """Serveur HTTP qui gère chaque requête dans un thread séparé pour ne pas bloquer."""
    daemon_threads = True

with ThreadingHTTPServer(("", PORT), ProxyHTTPRequestHandler) as httpd:
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
        sys.exit(0)
