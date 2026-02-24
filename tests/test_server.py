import subprocess
import sys
import time
import requests
import threading
from http.server import SimpleHTTPRequestHandler, HTTPServer
import socket
from pathlib import Path
import urllib.parse


def start_upstream_server(port, response_text="UPSTREAM OK"):
    """Start a tiny HTTP server that returns a fixed response for testing the proxy."""

    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header('Content-Type', 'text/plain')
            self.end_headers()
            self.wfile.write(response_text.encode('utf-8'))

    server = HTTPServer(('127.0.0.1', port), Handler)

    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


def wait_for_url(url, timeout=5.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            r = requests.get(url, timeout=1.0)
            return r
        except Exception:
            time.sleep(0.1)
    raise RuntimeError(f"Timeout waiting for {url}")


def test_server_root_and_proxy(tmp_path):
    """Starts the project's server.py and a small upstream server.

    Verifies that GET / returns index.html and /proxy/<encoded-url> correctly proxies the upstream.
    """

    # Start a small upstream server on a random free port
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        upstream_port = s.getsockname()[1]

    upstream = start_upstream_server(upstream_port, response_text="UPSTREAM OK")

    # Start the project server as a subprocess (run from repo root)
    repo_root = Path(__file__).resolve().parents[1]
    proc = subprocess.Popen([sys.executable, 'server.py'], cwd=str(repo_root), stdout=subprocess.PIPE, stderr=subprocess.PIPE)

    try:
        # Wait for the project's server root to become available
        root_url = 'http://127.0.0.1:8000/'
        r = wait_for_url(root_url, timeout=6.0)
        assert r.status_code == 200
        assert '<title>Les Fonds Perdus</title>' in r.text

        # Now test the proxy endpoint by requesting the upstream server via the proxy
        upstream_url = f'http://127.0.0.1:{upstream_port}/some-path'
        encoded = urllib.parse.quote(upstream_url, safe='')
        proxy_url = f'http://127.0.0.1:8000/proxy/{encoded}'

        pr = requests.get(proxy_url, timeout=5.0)
        assert pr.status_code == 200
        assert 'UPSTREAM OK' in pr.text
        # Proxy should add Access-Control-Allow-Origin
        assert pr.headers.get('Access-Control-Allow-Origin') == '*'

    finally:
        # Ensure servers are stopped
        proc.terminate()
        try:
            proc.wait(timeout=3)
        except Exception:
            proc.kill()

        upstream.shutdown()