#!/usr/bin/env python3
"""Serves the app on this computer, telling the browser not to keep old copies."""
import functools, http.server, pathlib


class Fresh(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


handler = functools.partial(Fresh, directory=str(pathlib.Path(__file__).resolve().parent))
http.server.ThreadingHTTPServer(('127.0.0.1', 5178), handler).serve_forever()
