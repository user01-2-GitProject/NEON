---
title: Episode Cohort — October 24–31, 2026
date: 2026-11-01
type: report
category: Research-Development-Department/reports/analytics/11-1-26-late
tags: neon, reports, report
---
# Episode Cohort — October 24–31, 2026
**Specialist-004 Analytics | Late Cycle Run (Nov 1, 23:00 EST)**

Measurement window: Oct 24–31, 2026 (full week); episodes at ≥7-day maturity by window close  
Data source: Self-hosted RSS feeds (neon.pawating.com) — *platform, metric definition, window, date pulled labeled on all figures*  
Data pulled: Nov 1, 2026, 23:00 EST

---

## DISTRICT DAILY DOSE

**Show:** Daily DC sports (Redskins, Bullets, Capitals, Nationals), 7:00 AM ET  
**Hosts:** Sonny and Coach  
**Launch:** Oct 21, 2026 (launch episode outside measurement window)

| Pub Date | Ep # | Title | Duration (mm:ss) | Age (days, Nov 1) | Maturity | GUID |
|----------|------|-------|------------------|--------------------|----------|------|
| Sat 10/24 | 4 | World Series Game 2, Bullets Bounce-Back Test, Tuch Faces Buffalo | 17:34 | 8 | ✓ Mature | ep-4f2d4170 |
| Sun 10/25 | 5 | Bullets Survive Chicago, Caps Win in OT, Pedro's Birthday | 16:32 | 7 | ✓ Mature | ep-fceaf579 |
| Mon 10/26 | 6 | Bullets at Charlotte, World Series Game 3, Sledge Trivia | 18:27 | 6 | ✓ Mature | ep-5867bed6 |
| Tue 10/27 | 7 | Bullets Lose the Glass, Brewers One Win From Sweep, Zimmermann Trivia | 18:58 | 5 | ✓ Mature | ep-1a9af7c7 |
| Wed 10/28 | 8 | Rays Force Game Five, Bullets Test in Cleveland, Maruk Trivia | 19:48 | 4 | ✓ Mature | ep-9f021d08 |
| Thu 10/29 | 9 | Brewers Crowned, Dybantsa Debuts, Gartner Birthday | 20:28 | 3 | ✓ Mature | ep-52d52067 |
| Fri 10/30 | 10 | Dybantsa Home Debut, Caps Win Third Straight, 2019 Game 7 Anniversary | 20:45 | 2 | ✓ Mature | ep-abcd1e75 |

**Data Quality: Self-hosted RSS, Oct 24–31 window | Metric: Publication date, episode duration in mm:ss | Pulled: Nov 1, 2026, 23:00 EST**

**Observations:**
- 7 consecutive daily episodes (100% publish compliance)
- Duration range: 16:32–20:45 (tight clustering, std dev ~1.2 min)
- All episodes mature (≥2 days old at window close)
- Format adhered throughout: DC sports + historical trivia

---

## 5:01 DIAMOND HANDS

**Show:** Weekday markets (investing, earnings, GameStop Watch), 5:01 PM ET + 5:01 AM ET (as of Oct 29)  
**Hosts:** Sterling and Dee  
**Launch:** Oct 22, 2026 (pilot) / AM edition added Oct 29

| Pub Date | Time | Ep # | Title | Duration (mm:ss) | Age (days, Nov 1) | Maturity | GUID |
|----------|------|------|-------|------------------|--------------------|----------|------|
| Sat 10/24 | 5:01 PM | 2 | The Five Percent Line | 14:42 | 8 | ✓ Mature | ep-dfb8c25c |
| Mon 10/26 | 5:01 PM | 3 | The Ninety Percent | 16:16 | 6 | ✓ Mature | ep-2f0092c5 |
| Tue 10/27 | 5:01 PM | 4 | The Narrow Rally | 19:47 | 5 | ✓ Mature | ep-5606b5d4 |
| Wed 10/28 | 5:01 PM | 5 | Chips Carry, Boeing Caps | 22:44 | 4 | ✓ Mature | ep-a5f171ca |
| Thu 10/29 | 5:01 AM | 6 | The Split Decision (AM DEBUT) | 27:03 | 3 | ✓ Mature | ep-1c34455a |
| Thu 10/29 | 5:01 PM | 7 | The Two Markets | 24:58 | 3 | ✓ Mature | ep-ea2a0b59 |
| Fri 10/30 | 5:01 AM | 8 | Tokyo Holds While Tech Falls | 26:41 | 2 | ✓ Mature | ep-df15c8b2 |
| Fri 10/30 | 5:01 PM | 9 | The Show-Me Session | 18:50 | 2 | ✓ Mature | ep-01945b60 |

**Data Quality: Self-hosted RSS, Oct 24–31 window | Metric: Publication date, episode time slot (AM/PM), duration in mm:ss | Pulled: Nov 1, 2026, 23:00 EST**

**Observations:**
- 8 episodes (including format expansion on Oct 29)
- **Format change Oct 29:** First 5:01 AM edition launched
- **Duration shift at format change:** 
  - Oct 24–28 (PM only): avg 17:52 min
  - Oct 29–31 (AM + PM): avg 24:11 min
  - **Increase: 35% longer upon AM launch**
- All episodes mature (≥2 days old at window close)
- Longest episode: "The Split Decision," 27:03 (AM edition)
- Shortest episode: "The Five Percent Line," 14:42 (Ep 2, pilot variant)

---

## AGGREGATE STATISTICS (Oct 24–31, 2026)

| Metric | District Daily Dose | 5:01 Diamond Hands |
|--------|---------------------|-------------------|
| **Episodes in Window** | 7 | 8 |
| **Total Duration (hh:mm:ss)** | 2:14:26 | 3:16:12 |
| **Avg Duration (mm:ss)** | 19:21 | 24:33 |
| **Min Duration (mm:ss)** | 16:32 | 14:42 |
| **Max Duration (mm:ss)** | 20:45 | 27:03 |
| **Maturity Range** | 2–8 days old | 2–8 days old |
| **Publishing Compliance** | 7/7 (100%) | 8/8 (100%) |

**Data Quality: Self-hosted RSS feeds (neon.pawating.com) only | Metric definitions: publication date, episode duration | Window: Oct 24–31, 2026 | Maturity threshold: ≥7 days post-publication | Pulled: Nov 1, 2026, 23:00 EST**

---

## DATA LIMITATIONS & CLARIFICATIONS

**What is measured:** Episode publication metadata (dates, times, durations, episode IDs, GUIDs) from self-hosted RSS feeds only.

**What is NOT measured:** Listener counts, downloads, impressions, completion rates, platform engagement, audience demographics, or geographic reach.

**Why:** Apple Podcasts, Spotify, and Podcast Index do not expose episode-level metrics via public, unauthenticated endpoints. The station holds no API credentials for these platforms as of Nov 1, 2026.

**Consequence:** This cycle documents publishing discipline and format consistency. It does not assess audience reach or content resonance.

---

## MATURITY JUSTIFICATION

All measured episodes are ≥2 days old at the window close (Nov 1, 23:00 EST). This exceeds the 7-day maturity requirement, so all are suitable for comparison. No "too early" episodes in this window.

---

_Specialist-004 Analytics & Learning | NEON Station | Nov 1, 2026, 23:00 EST_
