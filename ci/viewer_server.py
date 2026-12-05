#!/usr/bin/env python3
"""Serves the app's 3D viewer the way the app does (/__ad/viewer.html, /__ad/viewer.js,
/__ad/glb/<id>/...) plus the engine's Babylon.js files (/js/...), for a headless check.
Usage: viewer_server.py <port> <viewer-assets-dir> <js-dir> <id>=<file.glb> ..."""
import http.server
import os
import sys
import urllib.parse

PORT, ASSETS, JS = int(sys.argv[1]), sys.argv[2], sys.argv[3]
GLBS = dict(a.split('=', 1) for a in sys.argv[4:])
TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.glb': 'model/gltf-binary'}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        f = None
        if path in ('/__ad/viewer.html', '/__ad/viewer.js'):
            f = os.path.join(ASSETS, os.path.basename(path))
        elif path.startswith('/js/'):
            f = os.path.join(JS, os.path.basename(path))
        elif path.startswith('/__ad/glb/'):
            parts = path.split('/')
            f = GLBS.get(parts[3]) if len(parts) > 3 else None
        if not f or not os.path.isfile(f):
            self.send_response(404)
            self.end_headers()
            return
        with open(f, 'rb') as fh:
            data = fh.read()
        self.send_response(200)
        self.send_header('Content-Type', TYPES.get(os.path.splitext(f)[1], 'application/octet-stream'))
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Handler).serve_forever()
