---
title: NEON Data Sources Summary — November 1, 2026 Cycle
date: 2026-11-01
type: report
category: Research-Development-Department/reports/analytics/11-1-26
tags: neon, reports, report
---
# NEON Data Sources Summary — November 1, 2026 Cycle

**Window:** October 25–31, 2026 (full week) + November 1 maturity threshold  
**Data Pulled:** November 1, 2026, 23:59 UTC  
**Profile:** Specialist-004 (Analytics & Learning)

---

## ACCESSIBLE DATA SOURCES

This cycle pulls ONLY from publicly accessible or already-credentialed sources. No new accounts requested; no new credential acquisition attempted.

### 1. Self-Hosted Feeds (✓ ACCESSIBLE)

**Source:** neon.pawating.com/district-daily-dose/feed.xml and /501-diamond-hands/feed.xml

**What's available:**
- Episode titles
- Publication dates and times (RFC 2822 format)
- Episode durations (iTunes:duration, in seconds)
- Episode GUIDs (permanent identifiers)
- Enclosure URLs (audio file locations)
- Episode artwork URLs
- Episode descriptions

**What's NOT available:**
- Listener counts
- Download metrics
- Completion data
- Geographic distribution
- Platform-specific traffic

**Protocol:** RSS 2.0 with iTunes and Podcast Index namespaces; fetched Nov 1, 2026 via curl -L (following Cloudflare 301 redirect).

---

### 2. Apple Podcasts (✗ NO METRICS ACCESS)

**Presence:** Confirmed  
- District Daily Dose: https://podcasts.apple.com/us/podcast/district-daily-dose/id6827358088  
- 5:01 Diamond Hands: https://podcasts.apple.com/us/podcast/5-01-diamond-hands/id6827358038

**Access Level:** Public listing page only (no API credential in use; no direct metrics available)

**Why no metrics:** Apple Podcasts' download and impression API requires:
- Creator account with podcast ownership verified
- Paid API tier (Apple Podcasts Connect Developer)
- Not currently enabled for NEON

---

### 3. Spotify (✗ NO METRICS ACCESS)

**Presence:** Assumed (referenced in NEON project README; not directly verified this cycle)

**Access Level:** Public listing page only

**Why no metrics:** Spotify's listener and stream API requires:
- Artist/Creator account registration
- Verified ownership of podcast
- OAuth authorization flow
- Not currently enabled for NEON

---

### 4. Podcast Index (✗ NO METRICS ACCESS)

**Presence:** NEON feeds registered (podcast:guid present in RSS)  
- DDD: 4779c6ad-4454-49d4-baa4-468d26be9d63  
- DH: 7d3b1f52-9c04-4f6a-a1d3-501d1a5e0001

**Access Level:** Directory listing only (no API credential active)

**Why no metrics:** Podcast Index API requires:
- Account registration
- API key issuance
- Auth token on every request
- Not currently enabled for NEON

---

## MEASUREMENT INFRASTRUCTURE STATUS

| Source | Data Type | Status | Blocker |
|--------|-----------|--------|---------|
| Self-Hosted RSS | Metadata only (dates, durations) | ✓ Live | None |
| Apple Podcasts | Listener metrics, downloads | ✗ Blocked | No creator account / API credential |
| Spotify | Stream count, listener data | ✗ Blocked | No artist account / API credential |
| Podcast Index | Search index, discovery | ✓ Listed | No API key active |

---

## KEY IMPLICATION

**The station can verify episodes are publishing on time (metadata only) but cannot measure audience reach, engagement, or format resonance.** 

The three platforms carrying listener signals all require separate credential setup before any download or impression data can be retrieved. The self-hosted feeds provide publication infrastructure but no listening signal.

---

## DECISION: 30-Day Window (by November 30, 2026)

**Recommended action:** Secure read-only API credential or publisher account for at least one platform (Apple Podcasts recommended for reach in target market).

**Primary metric:** Verified 7-day download count for one episode of each show from that single platform.

**Owner:** Station Technical Lead + Editorial Head.

---

## APPENDIX: Data Pulled This Cycle

- **DDD Feed:** 12 total episodes; 8 in Oct 25–Nov 1 window; 7 mature (≥7 days old as of Nov 1 23:59 UTC)
- **Diamond Hands Feed:** 9 total episodes; 7 in Oct 25–Nov 1 window; 7 mature
- **Feed encoding:** UTF-8, XML 1.0, Cloudflare-delivered
- **Fetch timestamp:** Nov 1, 2026, 23:59 UTC
- **No errors:** Both feeds retrieved successfully; no missing items or truncation observed
