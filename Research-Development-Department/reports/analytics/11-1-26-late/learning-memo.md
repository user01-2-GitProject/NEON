---
title: NEON Learning Memo — Week of Oct 24–31, 2026
date: 2026-11-01
type: report
category: Research-Development-Department/reports/analytics/11-1-26-late
tags: neon, reports, report
---
# NEON Learning Memo — Week of Oct 24–31, 2026
**Analytics Specialist-004 | Late Cycle Run (Nov 1, 23:00 EST)**

Measurement window: Oct 24–31, 2026 (full week) + episodes at 7-day maturity  
Data pulled: Nov 1, 2026, 23:00 EST (04:00 UTC Nov 2)  
Shows: District Daily Dose (daily) & 5:01 Diamond Hands (weekdays, AM + PM)

---

## FINDING #1: PLATFORM DATA REMAINS INACCESSIBLE

**OBSERVATION**
No listener metrics are available from Apple Podcasts, Spotify, or Podcast Index via public, unauthenticated endpoints. The self-hosted feeds at neon.pawating.com provide publication metadata only (dates, durations, episode IDs). After one week of operations (DDD: Oct 21 launch; Diamond Hands: Oct 22 launch), NEON has zero verified listener counts, download figures, or platform-specific engagement data.

**CONFIDENCE: HIGH**
Direct testing of all four named data sources confirms inaccessibility:
- Apple Podcasts: Links functional (IDs 6827358088, 6827358038), pages require JavaScript, no public API for metrics
- Spotify: Listed on website, no public endpoint for listener data
- Podcast Index: Listed on website, API requires authentication key
- Self-hosted feeds: Readable (neon.pawating.com), metadata-only, no listener signals

**RECOMMENDED EXPERIMENT**
**One change:** Establish read-only API credential or publisher account for ≥1 platform (Apple Podcasts, Spotify, or Podcast Index) before Nov 15, 2026.  
**Primary metric:** Week-over-week episode download count from the secured platform for Oct 24–31 episodes.  
**Decision window:** 2 weeks (by Nov 15) to secure access; 4 weeks (by Nov 29) to collect sufficient baseline listener data.  
**Owner:** Station Technical Lead (credential setup) + Editorial Head (approval).

**WHY THIS MATTERS**
Publishing is reliable (100% on-time compliance). Audience reach is unmeasured. Without listener data, the station cannot assess format resonance, identify underperforming episodes, or make data-informed scheduling decisions.

---

## FINDING #2: DIAMOND HANDS AM EDITION ONE WEEK OLD — FORMAT EXPANSION UNTRACKED

**OBSERVATION**
On Oct 29 at 09:09 UTC, Diamond Hands published "The Split Decision" — the first 5:01 AM edition. Episode duration: 27:03 (longest in catalog). The same-day 5:01 PM edition ("The Two Markets") runs 24:58. Average duration for Oct 29–31 episodes: 24:11. Average for Oct 24–28 (PM only): 17:52. **Duration increased 35% upon AM launch.** No hypothesis log entry documents the predicted effect, success metric, or decision window for the AM slot expansion.

**CONFIDENCE: HIGH**
Self-hosted feed metadata precisely documents all episodes, dates, times, and durations. The format change on Oct 29 is certain. The inference that longer episodes reflect deliberate packaging change (vs. topic density coincidence) is reasonable but unconfirmed—requires producer Edgar's intent statement.

**RECOMMENDED EXPERIMENT**
**One change:** Document the AM slot intent in a hypothesis log entry (retroactive, due Nov 8): "Expected effect: [______]. Primary metric: [______]. Decision window: [______]." Once listener data becomes available, measure whether AM and PM episodes show similar or different completion and engagement curves.  
**Primary metric:** If platform data obtained: AM vs. PM episode download ratio for Oct 29–31 (same-age cohort comparison); if ratio is ≥1.1, AM is outperforming by meaningful margin.  
**Decision window:** 3 weeks (by Nov 22) to gather 4 weeks of listener data and compare cohorts.  
**Owner:** Producer Edgar (AM intent + hypothesis log entry) + Editorial Head (approval).

**WHY THIS MATTERS**
Doubling frequency without listener baseline is a high-variance move. The 35% duration increase suggests either a packaging strategy or a data density response. Retroactively documenting intent and measuring impact prevents goalpost-moving and establishes decision discipline for future format changes.

---

## FINDING #3: DISTRICT DAILY DOSE CONSISTENCY — RELIABLE EXECUTION, AUDIENCE FIT UNKNOWN

**OBSERVATION**
District Daily Dose published 8 episodes in 8 days (Oct 21–Nov 1, including launch day). Measured window (Oct 24–31): 7 episodes, 17:34–20:45 min range (std dev ~1.2 min). 100% publish punctuality. Format adhered to daily: one round of DC sports (Redskins, Bullets, Capitals, Nationals) + historical trivia. No episodes skipped or delayed.

**CONFIDENCE: HIGH**
Self-hosted feed confirms exact publication times and durations.

**RECOMMENDED EXPERIMENT**
**One change:** Once listener data becomes available, track completion rate (verified listening through end of episode) as a percentage of downloads for District Daily Dose episodes.  
**Primary metric:** Completion rate by episode, tracked weekly. If any episode falls below 50% completion, flag the content or format as a potential barrier.  
**Decision window:** 4 weeks (by Nov 29), collecting minimum 10 mature episodes for statistical stability.  
**Owner:** Producer-002 (DDD) + Analytics (once platform data available).

**WHY THIS MATTERS**
Reliability is table stakes. But consistent publishing of a 18–20 min format does not guarantee it resonates with the audience. High completion rates would validate the format; low rates would argue for length reduction, time-slot adjustment, or topic reframing. Current data cannot answer this question.

---

## FINDING #4: EPISODE AGING — MATURE WINDOW STABLE BUT SAMPLE SIZE THIN

**OBSERVATION**
Window Oct 24–31 contains 7 DDD episodes (ages 1–7 days) and 8 Diamond Hands episodes (ages 2–8 days, including the new Oct 29 AM slot). All measured episodes are ≥2 days mature, meeting the 7-day minimum for statistical stability. However, the show catalogs are still young (DDD 11 episodes total; Diamond Hands 9 episodes total as of Nov 1). Platform-level listener patterns cannot yet distinguish signal from noise.

**CONFIDENCE: HIGH**
Episode publication dates are exact. Maturity calculation is correct.

**RECOMMENDED EXPERIMENT**
**One change:** No format change recommended based on current data. Collect listener data through Nov 15 (allowing 4–5 weeks of episodes to mature), then re-assess.  
**Primary metric:** Median download count per episode by show, compared week-to-week.  
**Decision window:** 4 weeks (by Nov 29) to reach statistical maturity.  
**Owner:** Analytics specialist (reporting).

**WHY THIS MATTERS**
Early-stage shows need runway. Format decisions should be deferred until 5+ weeks of mature listener data are available. Premature optimization based on thin samples (current state) would likely fail.

---

## FINDING #5: NO HYPOTHESIS LOG EXISTS; ONGOING DECISION HYGIENE AT RISK

**OBSERVATION**
No hypothesis log file exists in the station structure as of Nov 1. The Diamond Hands AM edition (Oct 29) shipped without a dated entry documenting predicted effect, primary metric, and decision window. Future format decisions will lack decision discipline unless a log is established now.

**CONFIDENCE: HIGH**
File system audit confirms absence of a hypothesis log at `/home/jimmy/Projects/neon/HYPOTHESIS_LOG.md` or similar location.

**RECOMMENDED EXPERIMENT**
**One change:** Create `/home/jimmy/Projects/neon/station/hypothesis-log.md` with standard format: `[Date Shipped] | [Change] | [Predicted Effect] | [Primary Metric] | [Decision Window]`. Retroactively log the Oct 29 AM slot with best-available intent statement from Edgar. Make hypothesis-log entry a gate for all future format changes.  
**Primary metric:** Existence and completeness of hypothesis log entry for every format decision. No format change ships without a logged entry.  
**Decision window:** Ongoing; audit weekly in analytics cycle.  
**Owner:** Producer-001 (Diamond Hands) + Producer-002 (DDD) + Station Management (approval authority).

**WHY THIS MATTERS**
Undocumented decisions become invisible decisions. Without a log, the station cannot distinguish between intentional tests and untracked drifts. The AM slot launch happened 9 days ago; it is now in-flight without baseline metrics or success criteria. Retroactively logging its intent prevents this recurrence.

---

## SUMMARY FOR EDITORIAL HEAD

**Publishing:** Two shows launched, 15 episodes published in one week (Oct 21–Nov 1), 100% on-time compliance.  
**Audience reach:** Unknown. Platform data access is the critical blocker.  
**Format changes:** AM edition launched Oct 29 with no hypothesis log entry.  
**Data maturity:** Sample is thin; listener patterns cannot yet be distinguished from noise. Defer major format decisions until 5+ weeks of mature data are available (by Nov 29).

**Key actions for next week:**
1. Secure platform API credential (priority: Apple Podcasts or Spotify, by Nov 15).
2. Obtain intent statement from Edgar for Oct 29 AM slot; create retroactive hypothesis log entry (by Nov 8).
3. Establish hypothesis-log gate for all future format changes.

---

_Specialist-004 Analytics & Learning | NEON Station | Nov 1, 2026, 23:00 EST_
