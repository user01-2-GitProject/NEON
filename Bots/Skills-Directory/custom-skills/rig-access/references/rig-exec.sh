#!/bin/bash
# Drawbridge caller. Auth (since Claude's 2026-10-22 lockdown): the command
# server requires an Authorization: Bearer header; iggy's copy of the secret
# lives at ~/.config/command-server.token (0600) on this VM. The rig-side
# original is ~/.config/command-server.token on omarchy.
tunnel_proxy="${HTTPS_PROXY%:*}:3130"
curl --proxy "$tunnel_proxy" --max-time 30 -s -X POST -H "Authorization: Bearer $(cat ~/.config/command-server.token 2>/dev/null)" -d "$1" "http://100.123.164.55:7682/" | python3 -c "
import json, sys
d = json.load(sys.stdin)
if d.get('stdout'): print(d['stdout'], end='')
if d.get('stderr'): print('STDERR:', d['stderr'], end='', file=sys.stderr)
"
