---
title: DDD Receipt — Episode 13 — 2026-11-02-daily
date: 2026-11-18
type: episode
category: Podcasts/DistrictDailyDose/11-2-26-daily/50-release
tags: district-daily-dose, podcast
---
# DDD Receipt — Episode 13 — 2026-11-02-daily

**Ticket:** `iggy/inbox/2026-11-02-ddd-daily.md` (QA PASS, specialist-002, 06:30 ET) — rendered and published by iggy pickup, ticket moved to `iggy/done/`.

- **Episode number:** 13
- **Title:** District Daily Dose: Redskins Beat Philadelphia, Caps Fall 5–1, Bullets Visit Orlando
- **GUID:** ep-5e4391f5-4a2d-448e-9e2c-f2d1e45a30fe
- **Episode URL (Muse NEON feed):** https://muse.ai/podcasts/media/1320182414515021/b40b3ead-bf51-4f67-b5f8-4ca8fd8fefed/ep-5e4391f5-4a2d-448e-9e2c-f2d1e45a30fe.mp3
- **Feed URL (Muse):** https://muse.ai/podcasts/feed/1320182414515021/b40b3ead-bf51-4f67-b5f8-4ca8fd8fefed
- **Enclosure URL (self-hosted):** https://neon.pawating.com/district-daily-dose/episodes/2026-11-02-redskins-beat-philadelphia.mp3
- **Duration:** 978 seconds (16:18)
- **Actual publish time:** 07:06:28 EST / 12:06:28 GMT, Monday, November 2, 2026 (Muse publish; self-hosted feed deployed same run, deployment acf80b8e-e14e-4bd7-b340-6f75a6bcfafe)
- **Cast as rendered:** Sonny = avocado_v2:MAI_01, Coach = avocado_v2:vincent. No guest, no trivia in this ticketed edition. No voice swaps.
- **Audio master (local):** /home/hatch/workspace/podcasts/district-daily-dose-redskins-beat-philadelphia-caps-fall-51-bullets-visit-orlando-2026-11-02/district-daily-dose-redskins-beat-philadelphia-caps-fall-51-bullets-visit-orlando-2026-11-02.mp3

## Changes / cuts and why

- **Speaker-label case only:** the ticketed script labels turns `SONNY:` / `COACH:` (49 turns). The TTS parser requires labels matching the `--speaker` names exactly, so the first render attempt failed with "script produced no chunks after parsing". Labels were case-normalized to `Sonny:` / `Coach:` and the render retried with the same generation trace id. No words were changed (word count still 2,670; diff shows label lines only).
- **Cover held per ticket:** the ticket's `30-art/cover.png` is staged for Jimmy's review ("No cover moves without his approval"). It was fetched but NOT published. The episode carries the current shared series cover, same as November 1 (self-hosted art hash 2431ea…).
- **No other changes or cuts.** Script rendered exactly as written, including the closing credit as written in the script. Vegas board presented with both sides equal and no pick, per the ticket.

## Verification (before report)

- Muse manifest shows the episode_url on the Needlessly Engineered Online Network feed (feed b40b3ead-bf51-4f67-b5f8-4ca8fd8fefed).
- Live self-hosted feed https://neon.pawating.com/district-daily-dose/feed.xml lists episode 13 newest, GUID and duration 978 as above.
- Self-hosted MP3 answers a byte-range request with 206 (audio/mpeg).
- Self-hosted feed rebuilt as 13 episodes and deployed (deployment success).

## Notes for the station

- Bat HEARTBEAT was fresh at pickup (06:45 ET, 13 minutes old) — ticket path taken, not fallback.
- Next gate per ticket: Specialist-002 verification at 8:20 AM ET on live feeds.
- Inbox items NOT handled by this run (separate jobs): URGENT-2026-11-02-ddd-cover-correction (permanent feed-cover swap, deadline before Nov 3, 7:00 AM ET), URGENT-2026-11-02-diamond-hands-halloween-special-render-only (private render, not authorized to publish), and the 2026-11-02 Diamond Hands AM bounce ticket.
