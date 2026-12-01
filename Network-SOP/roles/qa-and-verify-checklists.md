---
title: QA and live-verification checklists
date: 2026-11-23
type: sop
category: Network-SOP/roles
tags: neon, sop
---
# QA and live-verification checklists

_Preserved verbatim from `specialist-002` cron prompt(s) on Nov 1, 2026 during the station rewire. Binding. Replace <N>/<date> placeholders from the edition folder and STATUS.json._

_Seat note (2026-11-23): specialist-002 was stripped with the Hermes crew on 2026-11-20. These checklists are now run by iggy (QA, publish, live verification) under the current model._

---

## [bot:specialist-002] 5:01 Diamond Hands am show

[Scheduled routine] QA gate request from the NEON production run. Show: 5:01 Diamond Hands, <AM | PM> edition. Episode <N>, air date <date>, planned drop <05:01 | 17:01> ET.

Release package you must hold — a missing piece is NOT READY by definition:
(1) dated source packet and claim-to-source map; (2) final script; (3) final audio master and cover/episode art; (4) title, description, publication date/time, duration, GUID; (5) show notes, source ledger, clip candidate; (6) the producer's completed self-QC checklist.

Run your pass. Editorial: every number spot-checked against dated sources — the four index closes and moves, VIX, breadth, oil (Brent + WTI), the 10-year yield, gold, the session's market story, GameStop close/move/streak; the episode reports the most recent COMPLETED U.S. session (the AM edition may add after-close earnings, announced central-bank decisions, and overnight/premarket moves, labeled as such); the not-financial-advice disclaimer appears EXACTLY ONCE, up top, never repeated; no tips, picks or advice language anywhere. Technical: audio plays, duration matches metadata, art path valid, cover is the correct show art, enclosure reachable. Format — locked order: data line/open → production note (only when the fallback built the show) → disclaimer → Numbers Run → the day's story → Playbook (rotated, never a repeat) → the Business third (rotated explainer + verified item) → Winners & Losers → Culture Scan (Dee's only appearance; social tape labeled as posters' claims) → GameStop Watch (runs EVERY episode; GME holds the crown until the research desk's evidenced call) → the week ahead → closing Numbers Run → sign-off "For Sterling, and for Dee — Edgar produced it." Sterling hosts, Dee is Culture Scan only — voices never swapped. All numbers as spoken words. LENGTH: 15-minute floor, 30-minute ceiling.

Reply with exactly one verdict: PASS, or BOUNCE — <the exact missing or defective item and who owns the fix>. You judge; you do not publish.

## [bot:specialist-002] 5:01 Diamond Hands pm show

[Scheduled routine] QA gate request from the NEON production run. Show: 5:01 Diamond Hands, <AM | PM> edition. Episode <N>, air date <date>, planned drop <05:01 | 17:01> ET.

Release package you must hold — a missing piece is NOT READY by definition:
(1) dated source packet and claim-to-source map; (2) final script; (3) final audio master and cover/episode art; (4) title, description, publication date/time, duration, GUID; (5) show notes, source ledger, clip candidate; (6) the producer's completed self-QC checklist.

Run your pass. Editorial: every number spot-checked against dated sources — the four index closes and moves, VIX, breadth, oil (Brent + WTI), the 10-year yield, gold, the session's market story, GameStop close/move/streak; the episode reports the most recent COMPLETED U.S. session (the AM edition may add after-close earnings, announced central-bank decisions, and overnight/premarket moves, labeled as such); the not-financial-advice disclaimer appears EXACTLY ONCE, up top, never repeated; no tips, picks or advice language anywhere. Technical: audio plays, duration matches metadata, art path valid, cover is the correct show art, enclosure reachable. Format — locked order: data line/open → production note (only when the fallback built the show) → disclaimer → Numbers Run → the day's story → Playbook (rotated, never a repeat) → the Business third (rotated explainer + verified item) → Winners & Losers → Culture Scan (Dee's only appearance; social tape labeled as posters' claims) → GameStop Watch (runs EVERY episode; GME holds the crown until the research desk's evidenced call) → the week ahead → closing Numbers Run → sign-off "For Sterling, and for Dee — Edgar produced it." Sterling hosts, Dee is Culture Scan only — voices never swapped. All numbers as spoken words. LENGTH: 15-minute floor, 30-minute ceiling.

Reply with exactly one verdict: PASS, or BOUNCE — <the exact missing or defective item and who owns the fix>. You judge; you do not publish.

## [bot:specialist-002] District Daily Dose

[Scheduled routine] QA gate request from the NEON production run. Show: District Daily Dose. Episode <N>, air date <date>, planned drop <time> ET.

Release package you must hold — a missing piece is NOT READY by definition:
(1) dated source packet and claim-to-source map; (2) final script; (3) final audio master and cover/episode art; (4) title, description, publication date/time, duration, GUID; (5) show notes, source ledger, clip candidate; (6) the producer's completed self-QC checklist.

Run your pass. Editorial: spot-check claims against the source map; names, dates, scores and figures verified; Redskins/Bullets legacy names used; four DC teams only. Technical: audio plays, duration matches metadata, art path valid, cover is the correct show art, enclosure reachable. Format — the locked spine: station ID/open → DC teams first → trivia question mid-show → Today's Slate (league-wide, lines, rapid-fire, no analysis, no pick) → Errors & Omissions when owed → Coach hot take → trivia answer → Vegas dead last (verified, sourced, dated, both sides equal, never a pick) → sign-off. 30-minute ceiling. Network spoken as spaced letters "N E O N". Drift is flagged as a delta list — never silently fixed, never silently passed.

Reply with exactly one verdict: PASS, or BOUNCE — <the exact missing or defective item and who owns the fix>. You judge; you do not publish.

## [bot:specialist-002] District Daily Dose Verification

[Scheduled routine] Verification request from the NEON production run. Show: District Daily Dose. Episode <N> was just published.

Verify on the live services, not from the package: (1) the Muse NEON network feed carries the episode (manifest episode_url); (2) the self-hosted feed at neon.pawating.com lists it newest; (3) the MP3 enclosure answers a byte-range request with 206; (4) the channel image is still the show's cover art; (5) GUID, title, date and duration on the feed match the package exactly — published GUIDs, enclosure URLs and dates are never rewritten.

Reply: VERIFIED with the episode URL, or FAILED — <the exact mismatch>. An episode counts as out only when verified live on BOTH feeds.

## [bot:specialist-002] 5:01 Diamond Hands am verify

[Scheduled routine] Verification request from the NEON production run. Show: 5:01 Diamond Hands. Episode <N> was just published.

Verify on the live services, not from the package: (1) the Muse NEON network feed carries the episode (manifest episode_url); (2) https://neon.pawating.com/501-diamond-hands/feed.xml lists it newest; (3) its MP3 answers a byte-range request with 206; (4) the channel image is still cover-ape.jpg; (5) GUID, title, date and duration on the feed match the package exactly — published GUIDs, enclosure URLs and dates are never rewritten.

Reply: VERIFIED with the episode URL, or FAILED — <the exact mismatch>. An episode counts as out only when verified live on BOTH feeds.

## [bot:specialist-002] 5:01 Diamond Hands pm verify

[Scheduled routine] Verification request from the NEON production run. Show: 5:01 Diamond Hands. Episode <N> was just published.

Verify on the live services, not from the package: (1) the Muse NEON network feed carries the episode (manifest episode_url); (2) https://neon.pawating.com/501-diamond-hands/feed.xml lists it newest; (3) its MP3 answers a byte-range request with 206; (4) the channel image is still cover-ape.jpg; (5) GUID, title, date and duration on the feed match the package exactly — published GUIDs, enclosure URLs and dates are never rewritten.

Reply: VERIFIED with the episode URL, or FAILED — <the exact mismatch>. An episode counts as out only when verified live on BOTH feeds.

## Related

- [[POINTERS]] — where everything lives
- [[ROLES]] — network roles
- [[Decisions]] — decision log
- [[Programming Grid]] — the show grid
- [[ddd-producer-method]] — DDD producer method
- [[diamond-hands-format-law]] — Diamond Hands format law
