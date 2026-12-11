---
id: NEON-12
title: Episode audio is finished by the browser; a locked phone leaves a script with no audio
status: waiting-on-jimmy
owner:
area: website
started_from: 9762e2ce
links: branch worktree-neon-12-audio, PR #334 (draft), Linear NEON-12
---

## Problem

After the script is written, the page has to keep asking the server to make
each piece of audio. If the phone locks, sleeps or reloads, the episode stays a
draft with a script and no audio.

## Plan

- The server makes the audio itself through the job queue once the script is
  saved.
- A 90-second hold stops an open page and the server from paying for the same
  piece twice; if the server job dies, the open page takes over.
- Needs a live test on Cloudflare (deploy + voice credits): Jimmy's OK.

## Log

- 2026-12-09, Gizmo (Claude): built the fix in PR #334. Type-check clean;
  598/600 tests pass (one failure needs MobileApp dependencies; one Sentry test
  was updated). Not run live.
- 2026-12-10, Gizmo (Claude): main (04b2bc16) added its own job named "audio"
  for cloned voices (`lib/clone-render.ts`, `app/api/cron/job/route.ts`).
  PR #334 also uses "audio", so it will conflict.

## Handoff

- **Where it is:** branch `worktree-neon-12-audio`, draft PR #334.
- **Done:** server-side audio, hold, tests.
- **Not done:** merge with main's clone-voice "audio" job; live test.
- **Next step:** rebase on main, rename this job (e.g. `finish-audio`) and
  check how it fits with clone-render; rerun tests.
- **Waiting on Jimmy:** OK to deploy and run one real episode as the live test.
