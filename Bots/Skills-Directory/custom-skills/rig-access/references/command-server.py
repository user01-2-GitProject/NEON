#!/usr/bin/env python3
"""Temporary command server for Jimmy's rig.

Jimmy runs this on his rig with: python3 command-server.py
It listens on port 7682 on all interfaces but is only reachable over his
Tailscale tailnet. NEVER expose it to the public internet.

iggy POSTs a shell command as the raw request body and gets back JSON
with stdout, stderr, and the return code. Each command has a 30s timeout.

Kill it when done: pkill -f command-server.py
"""
from http.server import HTTPServer, BaseHTTPRequestHandler
import subprocess
import json


class H(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers["Content-Length"])
        cmd = self.rfile.read(length).decode()
        try:
            out = subprocess.run(
                cmd, shell=True, capture_output=True, text=True, timeout=30
            )
            resp = json.dumps(
                {
                    "stdout": out.stdout,
                    "stderr": out.stderr,
                    "code": out.returncode,
                }
            )
        except Exception as e:
            resp = json.dumps({"error": str(e)})
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(resp.encode())

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 7682), H).serve_forever()
