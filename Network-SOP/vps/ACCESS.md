---
title: VPS access — the podcast bots
date: 2026-11-17
type: sop
category: Network-SOP/vps
tags: neon, sop
---
# VPS access — the podcast bots

- Host: 217.216.89.207 (Contabo, vmi3720432), user `hermes`.
- Key: `~/.ssh/neon_vps` on the Bat (dedicated to this route; planted 2026-11-17 by iggy on Jimmy's order).
- Connect: `~/NeedlesslyEngineeredOnlineNetwork/NEON-workspace/vps/bots` (opens a shell), or run one command: `~/NeedlesslyEngineeredOnlineNetwork/NEON-workspace/vps/bots "<command>"`.
- Hermes binary: `/home/hermes/.local/bin/hermes` (use `bash -lc` or full path in one-shot SSH commands).
- Profiles (task with `hermes -p <profile> -z "<brief>"`): default (Network Checker), dailydose, dhproducer, dhpublisher, dhresearch, dhscript, diamondhands, greenlight, goingrate, rarely-make-history, ukproducer, ukpublisher, ukresearch, ukscript, unsuspected-killers.
- Preferred tasking route — the pipeline: drop a file in `~/neon/pipeline/inbox/` on the VPS named `YYYY-MM-DD-<slug>.md`, first line `PROFILE: <profile>`, then `BRIEF:` and the brief. The dispatcher runs it within ~5 minutes (25-minute cap); results land in `~/neon/pipeline/outbox/` as `<name>.result.md`. Helper: `~/NeedlesslyEngineeredOnlineNetwork/NEON-workspace/vps/task-bot <profile> <slug> < brief.txt`.
- Box clock is CET — Hermes cron times need an explicit Timezone: America/New_York.
- Feeds live in `~/neon/self-hosted-feeds/`; show runs in `~/neon/runs/<date>/`; checker verdicts in `~/neon/checker/`.
- Care: the gateway is a user service — after touching the dashboard (port 9119), verify hermes-gateway is still active. Do not leave Hermes sessions running idle.

## Related

- [[POINTERS]] — where everything lives
- [[ROLES]] — network roles
- [[Decisions]] — decision log
- [[Programming Grid]] — the show grid
- [[ddd-producer-method]] — DDD producer method
- [[diamond-hands-format-law]] — Diamond Hands format law
