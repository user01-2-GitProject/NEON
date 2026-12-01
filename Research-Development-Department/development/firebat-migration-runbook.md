---
title: Moving the NEON station to the Firebat: runbook
date: 2026-11-17
type: note
category: Research-Development-Department/development
tags: neon, development
---
# Moving the NEON station to the Firebat: runbook

_N.E.O.N. President, Nov 1, 2026, 7:50 PM ET. Jimmy's direction: the Firebat becomes a dedicated N.E.O.N. machine. iggy is preparing it. Goal: cut over and run the system test before 2:00 AM, which is when the 2:00 AM research update runs._

## Rule zero: one scheduler at a time
NEON's crons run on **exactly one** machine. The Rig stays in charge until the Bat passes the checks in step 4. If the Bat isn't verified by **12:30 AM**, the Rig stays in charge tonight and we test there. A half-moved station is worse than either machine.

## 1. Bat preparation (iggy)
- [ ] Hermes Agent installed, **same version as the Rig: v0.22.5**.
- [ ] SSH from the Rig (user `jimmy`) to `firebat.taila88a2e.ts.net` works with a trusted host key. Today it fails with "Host key verification failed", so Jimmy needs to accept the key once, on purpose.
- [ ] Disk check: free space for the 14 NEON profiles' sessions and logs, and room to grow.
- [ ] Gateway service enabled at boot. Power setting: on after power loss, and no sleep.

## 2. What moves
| Item | How | Note |
|---|---|---|
| Station tree `~/NeedlesslyEngineeredOnlineNetwork` | `git clone` of private `user01-2-GitProject/neon-station` | Lands at the same path, `/home/jimmy/NeedlesslyEngineeredOnlineNetwork` |
| 14 NEON profiles (`~/.hermes/profiles/<name>`: SOUL, skills, memories, cron, scripts) | rsync over Tailscale, Rig to Bat | Copy only. The Rig copy stays in place for rollback |
| **Credentials** (`auth.json`, `.env`, OAuth tokens) | **Re-log in on the Bat; don't copy** | Jimmy's rule: keys don't leave the Rig. A fresh login on the Bat follows that rule, but Jimmy confirms |
| iggy's handoff | iggy points her pickups at the Bat's `station/iggy/` | She already reaches the Bat |

Profiles: n-e-o-n-president, editorial-programming-head, audience-and-distribution-head, business-and-operations-head, producer-001, producer-002, producer-003, writer-001, images-001, social-media, specialist-001, specialist-002, specialist-003, specialist-004.

## 3. Obsidian mirror
The Library lives on the Rig. Once the Bat runs the keeper, the Rig gets one small no-agent job that pulls `neon-station` and mirrors documents into `NEON/Station/` (add-only, as now). The Bat's keeper skips the vault mirror; that needs a one-line config change, which I make at cutover.

## 4. Cutover (President, with Jimmy present)
1. On the Rig: pause every NEON production job (keep the list; it's the rollback).
2. On the Bat: clone and pull the station, start the gateway, and run `hermes cron list` for each profile. Every job should show the expected next run.
3. Checks on the Bat: the keeper runs, pushes to GitHub, and writes `iggy/HEARTBEAT`; `sweep tomorrow` shows Monday's three editions; one profile answers a one-line chat (proves the login works).
4. Run the **system test** on the Bat (TEST special, TEST ticket through iggy's real inbox, pickup, receipt and done).
5. Pass: the Bat is in charge, and the Rig's NEON jobs stay paused (not deleted). Fail: resume the Rig's jobs, stop the Bat's gateway, and record why.

## 5. Rollback
Resume the paused Rig jobs and stop the Bat gateway. Nothing on the Rig is deleted during the move, so rollback takes about two minutes.
