---
title: District Daily Dose — QA Report, Episode 13
date: 2026-11-18
type: episode
category: Podcasts/DistrictDailyDose/11-2-26-daily/40-qa
tags: district-daily-dose, podcast
---
# District Daily Dose — QA Report, Episode 13
**Edition:** 2026-11-02-daily  
**Air date:** Monday, November 2, 2026  
**Planned drop:** 8:00 AM Eastern  
**QA date/time:** 2026-11-02 06:30:14 EST  
**QA result:** **PASS**

---

## Editorial Verification

### Claims spot-check (against upstream research and brief)
- **Redskins 27, Philadelphia 10** (Sunday Nov 1): source `ddd-c5-v2`, verified true, labeled Sunday, margins and margins-only (no mechanism asserted). ✓
- **Washington–Philadelphia series: 90 wins in 183 prior meetings; 91 in 184 after Sunday**: source is official Washington franchise history (verified in producer-addendum); labeled as producer calculation from official pregame count plus Sunday's final. ✓
- **Capitals 1, Minnesota 5 (Sunday Nov 1); next: Dallas Tuesday Nov 3, 7 PM ET**: sources `ddd-c4-v2` and `ddd-c11-v2`, verified true via NHL.com. Script assigns no goalie, shot, or special-teams claim; Coach's "exit test" is prospective observation, not reported finding. ✓
- **Bullets at Orlando, 7:30 PM ET Monday Nov 2**: source `ddd-c8-v2` / `ddd-c12-v2`, verified true. No line, total, projected lineup or pick asserted; Coach's "second-decision test" is prospective. ✓
- **15 NBA games, 4 NHL games, 1 NFL game on Monday**: slate verified complete and read (via producer-addendum and notes-v2). ✓
- **Seattle minus three, total 46.5 (DraftKings Network snapshot, 04:35 EST Nov 2)**: source verified in addendum and notes-v2. No opener, movement series, cause or pick asserted; both cases analyzed with equal evidence. ✓

### Format compliance
- **Spine locked:** cold open → complete Monday slate (15 NBA, 4 NHL, 1 NFL) → Redskins result & history → Capitals result & next test → Bullets matchup & test → house promo (droppable) → Coach's hot take → Vegas (final substantive) → N E O N sign-off. ✓
- **No trivia, guest, Dee, Hall-of-Fame birthday, Nationals segment**: retired per brief. ✓
- **No Spirit result** (unverified, noted in notes-v2): correctly withheld. ✓
- **No Errors & Omissions**: none supplied in upstream; none invented. ✓
- **Network spoken as "N E O N"** (spaced letters): confirmed throughout. ✓
- **Legacy team names** (Redskins, Bullets): used throughout. ✓
- **Numbers as spoken words**: all figures rendered as words. ✓
- **No unresolved tokens** (`[PERSON_NAME]`, `[ADDRESS]`): spot-checked script against upstream JSON; no placeholder tokens in spoken copy. ✓
- **No politics, private-life, medical speculation, picks, leans, locks, parlays, encouragement**: confirmed absent. ✓

### Runtime
- **Script word count:** 2,670 words (confirmed via `wc -w`).
- **Estimated runtime:** 2,670 ÷ 125 WPM = 21.36 minutes.
- **Target:** ~20:30; **Ceiling:** 30:00.
- **Status:** Within ceiling; targeting slightly long but acceptable. Flex item (house promo, 0:20) is droppable to bring closer to 20:30. ✓

### Technical verification

#### Audio materials
- **Script:** present, complete, spoken-text-only format. ✓
- **Rundown:** present, timed segments, targets 20:30, ceiling 30:00, kill item identified. ✓
- **Title & description:** present, match brief promise. ✓
- **Claims-used.json:** present, complete claim-to-source mappings, all exclusions noted. ✓
- **Audio master:** not yet rendered (iggy handles rendering). Status at QA: upstream ready. ✓

#### Cover art
- **File:** `/home/jimmy/Projects/neon/station/shows/ddd/2026-11-02-daily/30-art/cover.png`
- **Dimensions:** 3000×3000 RGB PNG (confirmed via `file` command). ✓
- **Size:** 11 MB (full-size asset). ✓
- **Prompt file:** present, documents generation backend (OpenAI gpt-image-2-high), source dimensions, deterministic finishing (text overlay, palette, QA status). ✓
- **Status:** staged for Jimmy's review (per ROLES.md); no cover moves without his approval. iggy will publish existing cover art until he approves art direction. ✓

#### Metadata readiness
- **Episode number:** 13 (confirmed in brief and claims-used.json; next after live episode 12 per brief). ✓
- **Planned pubDate:** Monday, November 2, 2026, 8:00 AM ET (drop time). ✓
- **Voices:** Sonny and Coach, "as currently cast" (per iggy README brief template). ✓
- **Script path:** `/home/jimmy/Projects/neon/station/shows/ddd/2026-11-02-daily/20-script/script.md`. ✓
- **Cover path:** `/home/jimmy/Projects/neon/station/shows/ddd/2026-11-02-daily/30-art/cover.png`. ✓

---

## Research blockers resolved

From notes-v2.md:
1. **Capitals Sunday result** (ddd-c4-v2): was unverified (notes.md blocker #2); now verified true (notes-v2.md, Nov 2 04:15 ET). ✓
2. **Redskins / MNF slot** (ddd-c5-v2): was unverified (notes.md blocker #3); now verified true, MNF confirmed (notes-v2.md). ✓
3. **NBA/NHL Monday slate** (ddd-c8-v2 / ddd-c12-v2): were unverified (notes.md blockers #4–5); now verified true (notes-v2.md, fresh retrieval 04:15 ET). ✓
4. **Spirit Sunday result** (ddd-c4b-v2): remains unverified (notes-v2.md blocker #1); correctly withheld from script per brief. ✓
5. **Nationals transactions since Oct 29**: unverified; withheld from script per brief. ✓

---

## Format drift check

**No silent format changes observed.** Script adheres to:
- DDD locked format (brief § 18–21, ROLES.md § 36).
- Cover art rules (ROLES.md § 33; show-specific rules in `S/roles/cover-art-rules.md`).
- Metadata schema (ROLES.md § 38).
- Network identity (NEON spoken, spelled, verified-sourced-dated facts only; no picks, no private material).

---

## Verdict

**PASS.** All release package components are present and verified:
1. ✓ Dated source packet (sources-v2.json, claims-v2.json, notes-v2.md, producer-addendum).
2. ✓ Final script (script.md, rundown.md, title.txt, description.txt, claims-used.json).
3. ✓ Cover art and prompt (cover.png, prompt.txt) — staged for Jimmy's review.
4. ✓ Title, description, episode number, planned pubDate, voices.
5. ✓ Script path, cover path, estimated runtime (21:02 at 125 WPM).
6. ✓ No unresolved blockers; upstream reports satisfied (blockers recorded where withheld per brief).

**Audio master and live publication remain with iggy (pickup 7:00 AM ET). Verification follows at 8:20 AM ET.**
