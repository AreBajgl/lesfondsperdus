import http.server
import socketserver
import urllib.request
import urllib.parse
import sys
import ssl

PORT = 8000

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

    def do_GET(self):
        """
        Gère les requêtes GET.
        Si le chemin commence par /proxy/, la requête est relayée vers l'URL cible.
        Sinon, sert les fichiers locaux.
        """
        # Si l'URL commence par /proxy/, on redirige vers l'URL cible
        if self.path.startswith('/proxy/'):
            try:
                # Enlève '/proxy/' et décode l'URL
                raw_path = self.path[7:]
                target_url = urllib.parse.unquote(raw_path)
                
                # Sécurité basique : Vérifier que l'URL cible est valide (http/https)
                if not target_url.startswith(('http://', 'https://')):
                    raise ValueError("URL cible invalide (doit commencer par http:// ou https://)")

                print(f"[Proxy] Incoming request for: {target_url}")
                
                # Création de la requête avec un User-Agent pour éviter les blocages (403/404)
                # Certains serveurs (comme Gallica) peuvent bloquer les requêtes sans User-Agent valide.
                req = urllib.request.Request(
                    target_url, 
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
