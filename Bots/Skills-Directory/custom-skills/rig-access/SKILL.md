# Rig Access

Run shell commands on Jimmy's rig over his Tailscale tailnet. The rig is his HP OmniDesk box running Omarchy (Arch), and it appears on the tailnet as device `omarchy`. Verified working 2026-10-18: Jimmy started the command server below and iggy ran a full package and AI tool inventory through it.

## Get on the tailnet

- Run `/opt/hatch/bin/tailscale status` and confirm this VM shows as connected and the rig is listed as device `omarchy`.

- If the VM is not joined, run `/opt/hatch/bin/tailscale up` and show Jimmy the approval link it prints. Only he can approve the device, so wait for him to confirm before continuing.

- Read the rig's current tailnet IP from the status output. It was 100.123.164.55 on 2026-10-18, but always recheck because it can change.

- Know that SSH from this sandbox does not work. The egress proxy passes only curl-shaped traffic, so raw SSH clients fail even over the tailnet. The command server below is the working route.

## Have Jimmy start the command server

- **CURRENT FORM (since Claude's lockdown, verified on the box 2026-10-22 23:30):** the drawbridge is `~/command-server-secure.py` on the rig — a separate locked-down script, NOT the old `~/command-server.py` and NOT the reference copy beside this file (that one is the pre-lockdown unauthenticated server; do not have Jimmy run it). Claude started it detached (no terminal, PPID 1-style reparent, first seen PID 471261 at 23:20:50 on 2026-10-22); it listens ONLY on the rig's tailnet address 100.123.164.55:7682 and enforces the Bearer token. Open = that script is running (Jimmy can start it in any terminal, or detached; it survives terminal closure because Claude launched it detached). Close = `pkill -f command-server-secure.py` on the rig. There is no systemd unit for it.

- Older form (pre-2026-10-22): Jimmy ran `python3 ~/command-server.py` in a terminal he kept open; closing the terminal killed it. Kept here so old notes make sense.

- Each command runs with a 30 second timeout, so split long work into smaller commands.

## Run commands on the rig

- **AUTH (added 2026-10-22, Claude's lockdown):** the server now answers only on Tailscale AND requires `Authorization: Bearer <token>` on every call. The token lives on the rig at `~/.config/command-server.token`. Without the header the server returns HTTP 401 `{"error": "unauthorized"}` (iggy-verified 2026-10-22 23:24). HANDOFF COMPLETED 2026-10-22 23:27: Jimmy supplied the token in chat; iggy's copy is at `~/.config/command-server.token` on her own VM (0600, 43 bytes), and rig-exec.sh sends the header from that file. Verified live immediately after: `hostname` → omarchy, inbox listing OK. Never print the token value in chat, memory, or logs.

- POST the shell command as the raw request body through the tunnel proxy. Reuse the runtime proxy with only its port changed to 3130, as the Tailscale connector doc describes.

```sh
tunnel_proxy="${HTTPS_PROXY%:*}:3130"
curl --proxy "$tunnel_proxy" --fail-with-body -X POST --data-binary 'hostname' "http://<rig-tailnet-ip>:7682/"
```

- The server answers with JSON carrying stdout, stderr, and the return code. Read all three before deciding a command worked.

- Confirm the server is live with one harmless command, such as `hostname`, before doing real work.

- Prefer read-only commands when auditing. Anything destructive needs Jimmy's explicit approval first, like any other destructive action.

## Close the door when done

- Tell Jimmy to kill the server when the work is finished. He runs `pkill -f command-server.py` on his rig.

- Treat every session as temporary. Never assume the server is still running from an earlier session. Verify with a harmless command first.

## Available connectors

- [Tailscale](/opt/hatch/connectors/tailscale/CONNECTOR.md) for joining Jimmy's tailnet and reaching the rig through the tunnel proxy.

- Use `muse.connector_search` to find other connectors and `muse.skill_search` to find related skills.

- If nothing here fits, look on the web for a maintained API or MCP server and set it up with [Custom Connectors and MCPs](/opt/muse/skills/custom-connector-setup/SKILL.md), or build a custom connector.
