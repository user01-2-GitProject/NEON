---
title: N.E.O.N. — Shows & Pipeline: Current State
date: 2026-11-05
type: sop
category: Network-SOP
tags: neon, sop
---
# N.E.O.N. — Shows & Pipeline: Current State

_Briefing written by Jimmy_ Nov 4th 2026

## The network

N.E.O.N. — the Needlessly Engineered Online Network. Robot-made is network law, stated openly: the shows are made by AI and say so. Two shows are live. NEON is not yet a business — no revenue, no registration; it becomes one when someone pays for something or Jimmy registers it.

## Show 1 — District Daily Dose (DC sports, daily)

- **What:** Daily Washington DC sports show. The four teams only: Redskins (Commanders), Bullets (Wizards), Nationals, Capitals. Legacy names — Redskins, Bullets — are always used.
- **Hosts:** Sonny (warm, sharp, dry; the historian) and Coach (gruff, film-first, hype-skeptical).
- **Cadence:** Every day, out at 7:00 AM ET. Latest: Episode 10, Fri Oct 30, 2026.
- **Format law (fixed running order):** station ID / open → DC first (the four teams lead) → trivia question mid-show → Today's Slate (all teams league-wide, with lines, rapid-fire, no analysis, no picks) → Errors & Omissions when one is owed → Coach's hot take → trivia answer → Vegas dead last → sign-off.
- **Rules:** 30-minute ceiling. Every number verified, sourced, and dated. Vegas segment is a verified market read — both sides at equal strength, never a pick. "Not financial advice" is spoken once up top, never repeated.

## Show 2 — 5:01 Diamond Hands (markets, twice daily)

- **What:** The markets show. Host: Sterling. Dee drops in for the culture scan (meme-culture color, not a co-host).
- **Cadence:** Twice daily since Oct 29 — the 5:01 AM edition and the 5:01 PM edition ET, one shared episode numbering. Latest: Episode n/a, Fri Nov 4, 2026 ("emergency-diamond-hands-local.mp3").
- **Format staples:** market data line up top, the disclaimer once up top and never repeated, Numbers Run, the Playbook lesson, a plain-English company explainer, Winners & Losers, Dee's Culture Scan, **GameStop Watch in every episode** (GME holds the meme-stock crown until another takes it by an evidenced call), week-ahead, closing Numbers Run. 15-minute floor, 30-minute ceiling.
- **Rules:** No advice, no buy/sell/hold calls, strategies taught and never prescribed. Market figures verified, sourced, dated.
--_Note from jimmy - this episode was intentionally made generic to serve as an emergency backup_
## The pipeline today (2026-11-4)

- **Production is one bot:** One bot delegates to sub-agents in order to complete the workflow. 
   1. Research
   2. Script
   3. Producer
   -- QA review from Show bot
   4. Publication
   
- **Emergency episodes** backups exist in the shows page on the website, last resort procedure: iggy (Muse) researches, scripts, renders, publishes, and verifies both shows right now. This is interim coverage, not the end state. Rendering uses Muse podcast voices as a stopgap; all-new shows are to be born on the free local voice path (Kokoro), never Muse voices.
- **Completed Episode conditions:** An episode counts as out only when verified live on both feeds.
- **Feeds (self-hosted, owned outright):** https://neon.pawating.com/district-daily-dose/feed.xml and https://neon.pawating.com/501-diamond-hands/feed.xml — static site on Cloudflare Pages (project `neon-feeds`), built from per-show episode manifests. The site wears the N-and-satellite NEON mark.
- **Distribution:** Apple Podcasts (District Daily Dose id 6827358088; 5:01 Diamond Hands id 6827358038), Spotify, Podcast Index, TrueFans (listed; claiming the dashboards is Jimmy's pending tap). PodSEO reported Oct 30: District Daily Dose ranks #1 on Apple Podcasts US for "districts" and #1 for "daily doses", #9 for "neon".
- **Covers:** Each show has one permanent show cover. The Diamond Hands ape cover moved to a new file address (show-cover-ape.jpg) on Oct 30 to force Apple to drop the retired art it kept serving; Apple's flip is being checked Oct 31. Episodes also carry per-episode covers. **Jimmy's ruling (Oct 30): per-episode covers stay, but only under a locked prompt formula for consistent design — and the design direction gets decided first.** Until he rules, cover practice does not change.
- **Station check:** iggy runs a daily 07:20 ET station check — both shows present on both feeds, production jobs armed.
- **Inputs law:** Gemini is cut — it is not an input to either show (since Oct 27). Research returns follow the house pattern: JSON for the data layer (sources, figures, citations), Markdown for the thinking layer.

## Where these profiles fit

Profiles for **Research, Scripts, Production, Publisher** all reside on the **_VPS_** with the **Shows Bot** who is the lone active bot. 
## Standing laws for anyone operating NEON

- Deadlines are the product. If Jimmy is unavailable and a show is due, **the show goes on** and is reported after — no per-episode approval gate.
- Jimmy's approval still gates: launches and retirements, name or brand changes, feed/GUID/directory migrations, DNS/Cloudflare changes, credential grants, and any change to show format law or cover/design direction.
- Verified facts only; no silent voice swaps; no format drift fixed silently — drift is flagged as a delta list.
- Listener suggestions are weighted input, never law. Authority order: Jimmy > Iggy (who generally acts directly on jimmy's word) > listeners.

## Related

- [[POINTERS]] — where everything lives
- [[ROLES]] — network roles
- [[Decisions]] — decision log
- [[Programming Grid]] — the show grid
- [[ddd-producer-method]] — DDD producer method
- [[diamond-hands-format-law]] — Diamond Hands format law
