---
title: Firebat bloat audit — 2026-11-01
date: 2026-11-01
type: report
category: Research-Development-Department/reports
tags: neon, reports, report
---
# Firebat bloat audit — 2026-11-01

Audited by the President (read-only; nothing removed). Disk: 43 GB used of 468 GB. RAM: 15 GB, ~400 MB free.

## A. Safe to remove (recommended)
| Item | Size | Why |
|---|---|---|
| 3 local LLM servers (llama-lfm3/qwen3/r1) + tiny-moe proxy, auto-start | ~5.2 GB RAM | No profile uses them; disable services, keep model files |
| ~/LFM3-1.7B-QAD-Q4_0.gguf | 1.0 GB | Stray model at home root; not used by any service |
| ~/.cache/huggingface (LFM3-Omni-2B) | 1.6 GB | Unused download |
| apt package cache (/var/cache/apt) | 1.8 GB | Re-downloadable |
| Old kernel 6.14 (image/modules/headers) | ~0.6 GB | Running 7.0.0-42 |
| Firefox / pip / node-gyp / electron / npm caches | ~1.3 GB | Rebuild on demand |
| ~/.hermes/cache/uv | 375 MB | Rebuilds on demand |
| ~/rustdesk-install + install/run logs | 107 MB | Installer leftovers; RustDesk stays |
| ~/bat-*.log, bat-hermes-preclean-2026-11-01, empty logs | <1 MB | Setup leftovers |

## B. Probably not needed on a production rig (Jimmy's call)
Thunderbird (314 MB), LibreOffice, Rhythmbox, Celluloid, Hypnotix, Transmission, Drawing, Pix, Simple Scan, Warpinator, Webapp Manager. RustDesk is installed twice (system .deb + flatpak) — keep one. `omp` CLI (264 MB) — OMP was disabled for security on the old rig.

## C. Keep
Timeshift snapshots (13 GB, 4 restore points), Kokoro voice lab (~/tts-lab), ~/models (until the local-model plan is decided), Obsidian + both flatpak runtimes (RustDesk uses 25.08, Obsidian 26.08), Tailscale, ssh, Hermes and its tools.

## D. Bot bloat (biggest usage saver)
Every bot loads 37–72 skills, the same 3 MCP servers (spqr, node_repl, linear-server), and up to 10 plugins, mostly unrelated to NEON (Apple, devops, software development, SPQR, Linear, Tailscale, Codex/Claude imports). These ride along in prompts every turn.
