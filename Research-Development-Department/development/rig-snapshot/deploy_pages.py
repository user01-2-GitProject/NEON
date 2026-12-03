#!/usr/bin/env python3
"""Deploy a static tree to Cloudflare Pages via the Direct Upload flow.

Usage: deploy_pages.py <project> <site_root>
Account credential comes from the custom.cloudflare connector machinery.
The short-lived upload JWT is handled in memory only and never printed.
"""
import base64
import hashlib
import json
import mimetypes
import sys
import urllib.request
import uuid
from pathlib import Path

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

ACCT = "2e0de9a553f54a0960d15cdb17abe439"
BASE = "https://api.cloudflare.com/client/v4"


def call(req):
    try:
        with urllib.request.urlopen(req, timeout=300) as resp:
            return read_json_response(resp)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        print(f"HTTP {e.code}: {body[:600]}")
        raise SystemExit(1)


def account_req(method, path, data=None, ctype=None):
    req = urllib.request.Request(BASE + path, data=data, method=method)
    if ctype:
        req.add_header("Content-Type", ctype)
    add_surrogate_to_request(req, "custom.cloudflare", allowed_hosts=["api.cloudflare.com"])
    return req


def jwt_req(method, path, jwt, data=None, ctype=None):
    req = urllib.request.Request(BASE + path, data=data, method=method)
    req.add_header("Authorization", f"Bearer {jwt}")
    if ctype:
        req.add_header("Content-Type", ctype)
    return req


def multipart(fields):
    boundary = "----py" + uuid.uuid4().hex
    body = b""
    for name, value in fields:
        body += f"--{boundary}\r\n".encode()
        body += f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode()
        body += value.encode() if isinstance(value, str) else value
        body += b"\r\n"
    body += f"--{boundary}--\r\n".encode()
    return body, f"multipart/form-data; boundary={boundary}"


def asset_id(path: Path) -> str:
    # Cloudflare Pages asset hash (from wrangler source): blake3 hex of the
    # base64 file contents concatenated with the extension (no dot), 32 chars.
    import blake3

    raw = path.read_bytes()
    ext = path.suffix.lstrip(".")
    return blake3.blake3(base64.b64encode(raw) + ext.encode()).hexdigest()[:32]


def main() -> int:
    project, root = sys.argv[1], Path(sys.argv[2])
    files = {"/" + str(p.relative_to(root)): p for p in sorted(root.rglob("*")) if p.is_file()}
    ids = {path: asset_id(p) for path, p in files.items()}
    print("files:", {k: v for k, v in ids.items()})

    tok = call(account_req("GET", f"/accounts/{ACCT}/pages/projects/{project}/upload-token"))
    jwt = tok["result"]["jwt"]
    print("upload token: obtained")

    res = call(jwt_req("POST", "/pages/assets/check-missing", jwt,
                       data=json.dumps({"hashes": list(ids.values())}).encode(),
                       ctype="application/json"))
    missing = set(res.get("result") or [])
    print("missing assets:", len(missing))

    if missing:
        # Upload in batches: one giant POST of every asset dies in the
        # egress proxy (SSL EOF on _send_output). ~6MB raw per batch.
        items = []
        for path, aid in ids.items():
            if aid in missing:
                raw = files[path].read_bytes()
                items.append((aid, {
                    "key": aid,
                    "value": base64.b64encode(raw).decode(),
                    "metadata": {"contentType": mimetypes.guess_type(path)[0] or "application/octet-stream"},
                    "base64": True,
                }, len(raw)))
        batch, batch_bytes, done = [], 0, 0
        batches = []
        for aid, item, n in items:
            if batch and batch_bytes + n > 6_000_000:
                batches.append(batch)
                batch, batch_bytes = [], 0
            batch.append(item)
            batch_bytes += n
        if batch:
            batches.append(batch)
        for i, b in enumerate(batches, 1):
            for attempt in range(3):
                try:
                    up = call(jwt_req("POST", "/pages/assets/upload", jwt,
                                      data=json.dumps(b).encode(), ctype="application/json"))
                    break
                except SystemExit:
                    if attempt == 2:
                        raise
                    print(f"batch {i}: HTTP error, retrying")
                except Exception as e:
                    if attempt == 2:
                        raise
                    print(f"batch {i}: {type(e).__name__}, retrying")
            if not up.get("success"):
                print("upload failed on batch", i, str(up)[:600])
                return 1
            done += len(b)
            print(f"uploaded batch {i}/{len(batches)} ({done}/{len(items)} assets)")

    manifest = json.dumps({path: aid for path, aid in ids.items()})
    body, ctype = multipart([("manifest", manifest), ("branch", "main")])
    dep = call(account_req("POST", f"/accounts/{ACCT}/pages/projects/{project}/deployments",
                           data=body, ctype=ctype))
    print("deployment success:", dep.get("success"))
    r = dep.get("result") or {}
    print("deployment url:", r.get("url"))
    print("deployment id:", r.get("id"))
    if not dep.get("success"):
        print(str(dep)[:600])
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
