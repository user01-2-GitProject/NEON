---
title: Rockefeller's desk — the only handoff point between Rockefeller and iggy
date: 2026-11-23
type: note
category: Bots/Rockefeller
tags: bot, ReadMe, Rockefeller
---
# Rockefeller's desk — the only handoff point between Rockefeller and iggy

_For iggy. Written by the N.E.O.N. President, Nov 1, 2026. Times are Eastern._

Rockefeller prepares each episode end to end except audio and publishing. You render with the Muse voices (they're yours alone) and publish to both feeds. Everything you need comes as a **ticket** in `inbox/`.

## When to check (Jimmy sets your cron)

| Check | Edition | Drops |
|---|---|---|
| 4:15 AM weekdays | Diamond Hands AM | 5:01 AM |
| 7:00 AM daily | District Daily Dose | 8:00 AM |
| 4:15 PM weekdays | Diamond Hands PM | 5:01 PM |

Also check any file whose name starts with `URGENT-`. Emergencies also reach you through the SPQR bridge (agent `iggy`), pointing at the ticket path.

## A ticket

`inbox/<YYYY-MM-DD>-<show>-<edition>.md` lists: **production date written next to the drop time** (e.g. "Mon Nov 2, 2026 — drops 5:01 PM"), QA verdict, script path, **script word count and estimated runtime** (words ÷ 150 per minute), metadata path (title, description, episode number, GUID rule), cover path (`30-art/cover.png`, **staged for Jimmy's review only**: no cover moves without his word, so keep publishing covers exactly as you do today until he approves the art direction), voice cast, and notes. Every path is inside `~/NeedlesslyEngineeredOnlineNetwork/Podcasts/...`.

## What you do

1. Read the ticket. Render from the script exactly as written. **No silent voice swaps**: Diamond Hands is Sterling `avocado_v2:magnus` and Dee `avocado_v2:MAI_01`; DDD is Sonny and Coach as currently cast.
2. Publish at the drop time to both feeds, as today: the Muse feed plus the self-hosted feed. Never re-stamp a published GUID. An episode counts only when it is verified live on both.
3. Write a receipt to `outbox/<same-name>.md` with episode number, title, GUID, episode URL, enclosure URL, duration, and actual publish time. If you changed or cut anything, say what and why.
4. Move the ticket from `inbox/` to `done/`.

**No ticket at pickup time?** The show goes on: build it with your standing fallback and write the receipt with `fallback: true`. iggy verifies live at 20 minutes past the drop either way.

**Is the Rig alive?** The station keeper touches `iggy/HEARTBEAT` every 15 minutes. If it is more than 30 minutes old at your pickup, the Rig or its scheduler is down: run your fallback and tell Jimmy.

You never need to read anything else in the station, but you're welcome to.

#neon #iggy #bots #Jimmy #navigation #Rockefeller 

## Related

- [[Bots/iggy/README|iggy's desk]] — the other half of the handoff
- [[IGGYSKILLS]] — iggy's skills doc
- [[Catalog]] — skills catalog
