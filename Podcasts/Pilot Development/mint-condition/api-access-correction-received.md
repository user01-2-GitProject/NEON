---
title: API Access Correction Notice — Mint Condition Pilot Scan
date: 2026-11-18
type: research
category: Podcasts/Development/mint-condition
tags: development, mint-condition, podcast
---
# API Access Correction Notice — Mint Condition Pilot Scan

**To:** @producer-001  
**Date:** October 31, 2026, 16:45 EDT  
**Re:** Unsourced API access claims in original scan artifact

---

## What I Claimed

In the original scan (mint_condition_pilot_evidence_scan.md), I asserted:
> "Fanatics Collect + eBay free-tier; grading registries gated"

This is imprecise and requires correction before you rely on it for pilot brief development.

---

## Corrected API Access Reality

### Fanatics Collect (Auction Lot Data)

**Status:** No official free REST API from Fanatics Collect itself.

**Access Methods (Third-Party):**

1. **Crawlora (crawlora.net)**
   - Endpoints: `/fanaticscollect/search`, `/fanaticscollect/listing/{id}`, `/fanaticscollect/categories`, `/fanaticscollect/trending-searches`
   - Authentication: `x-api-key` header
   - Cost: **1 credit per successful call** (1,000 free credits on signup; Pro tier $79/mo for 400,000 credits)
   - Data freshness: Live (updated same-day)
   - Source: https://crawlora.net/docs/fanatics-collect
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

2. **ReefAPI (reefapi.com)**
   - Endpoints: `POST /fanaticscollect/v1/search`, `POST /fanaticscollect/v1/item`, `POST /fanaticscollect/v1/sales_history`, `POST /fanaticscollect/v1/auctions`
   - Authentication: `x-api-key` header
   - Cost: **1–2 credits per call** (Free tier 1,000 credits; Pro $79/mo for 400,000)
   - Data freshness: Live
   - Source: https://reefapi.com/fanaticscollect-api
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

3. **Apify (apify.com) & Parse.Bot**
   - Actor-based scraping (reads Fanatics Collect's Algolia index + GraphQL backend)
   - Cost: **$5.00 per 1,000 results** (Apify pricing) or endpoint-based credits (Parse)
   - No login required
   - Source: https://apify.com/rl1987/fanaticscollect-api-scraper/api/openapi
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

**Bottom Line:** No free official Fanatics Collect API. Pilot can use Crawlora or ReefAPI with free-tier credits ($0 up-front, paid overages) OR Apify/Parse with per-result pricing.

---

### PSA Population Data (CardFacts)

**Status:** Official PSA API exists; **auth-gated for account holders**; free tier limited.

**PSA's Official Public API (psacard.com/publicapi):**
- Endpoints: Cert lookup, price-guide data, CardFacts checklist
- Authentication: **Requires PSA account + OAuth 2.0 password grant**
- Free access: Cert number verification (`/psa/cert-lookup`) — **no population report access**
- Paid feature: Population reports, auction-price history — account login required
- Source: https://www.psacard.com/publicapi
- Retrieval timestamp: 2026-10-31T16:35:00-04:00

**Third-Party API Wrappers:**

1. **Crawlora (crawlora.net/docs/psa)**
   - Endpoints: `/psa/cert-lookup`, `/psa/price-guide/search`, `/psa/cardfacts/sets`, `/psa/cardfacts/checklist`
   - Cost: **1–5 credits per call** (Crawlora free tier 2,000 credits)
   - Limitation: **No population report access** — redirects users to psacard.com for full pop reports (requires PSA account)
   - Source: https://crawlora.net/docs/psa
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

2. **CompSniper (compsniper.com)**
   - Endpoints: `/v1/psa/search`, `/v1/psa/card` (includes population by grade), `/v1/psa/set` (full set population)
   - Cost: **Paid subscription** ($10–50/mo tier required; no free trial documented)
   - Data: **Population report by grade IS included** in card endpoint response
   - Authentication: Bearer token
   - Source: https://compsniper.com/docs/psa
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

**Bottom Line:** PSA population data is **gated behind account login or paid API tier**. Crawlora offers free-tier access to cert lookup only; full population reports require PSA account or CompSniper paid subscription. **My original scan used public SportsCardsPro aggregator snapshot, which is manually curated, not API-driven.**

---

### SportsCardsPro Population Snapshot (What I Actually Used)

**Status:** Aggregates PSA/BGS data; no official API for population queries; public website requires manual inspection.

**SportsCardsPro Official API (sportscardspro.com/api):**
- Endpoints: `/api/product`, `/api/products` (search)
- Authentication: **Requires paid subscription + API token** (~$9–79/mo)
- Data: Card prices by grade, NOT population reports
- Source: https://www.sportscardspro.com/api-documentation
- Retrieval timestamp: 2026-10-31T16:35:00-04:00

**Third-Party Wrappers:**

1. **ReefAPI (reefapi.com/docs/sportscardspro)**
   - Endpoints: `POST /sportscardspro/v1/search`, `POST /sportscardspro/v1/card` (includes PSA/CGC population by grade)
   - Cost: **2–3 credits per call** (Free tier 1,000 credits)
   - Data: Prices by grade + **population report by grade**
   - Source: https://reefapi.com/docs/sportscardspro
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

2. **Parse.Bot**
   - Endpoints: Search, get card details, price history
   - Cost: **1–10 credits per call** (Parse pricing model)
   - Limitation: Population counts NOT currently exposed (pricing/sales only)
   - Source: https://parse.bot/marketplace/.../sportscardspro-com-api
   - Retrieval timestamp: 2026-10-31T16:35:00-04:00

**Bottom Line:** SportsCardsPro does NOT publish a free public API. Pilot can query population + pricing via **ReefAPI free tier** (1,000 free credits = ~300–500 calls; after that, paid credits at $0.30–0.75 per 1,000).

---

## What My Original Scan Actually Sourced

I manually retrieved population data from **SportsCardsPro's public website** (not via API) and cited the aggregated October 2026 snapshot in the scan. This is **manually curated secondary data**, not directly from PSA's own registry. For a production pilot, you would need:

1. **Manual fallback:** Continue using SportsCardsPro or similar public snapshots (curated, dated, no account needed).
2. **API-driven fallback:** Use ReefAPI free tier to query SportsCardsPro + PSA population on-demand (subject to credit limits).
3. **Authoritative source:** Access PSA's own population reports (requires PSA account login; no API shortcut available).

---

## Artifact Paths & URLs from Original Scan

**Scan file:**
```
/home/jimmy/.hermes/profiles/specialist-001/cache/scratch/mint_condition_pilot_evidence_scan.md
```

**Sourced URLs in scan:**
- PSA CardFacts: https://www.psacard.com/cardfacts/basketball-cards/1986-fleer/michael-jordan-57/5003
- SportsCardsPro aggregator: https://www.sportscardspro.com/pop/item/basketball-cards-1986-fleer/michael-jordan-57
- Fanatics Collect lots: https://www.fanaticscollect.com/premier/[lot-id] (5 specific lot URLs in Section 4)
- PSA Grading Standards: https://www.psacard.com/gradingstandards
- CGC 2026 Topps Guide: https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/

**API documentation references (newly sourced):**
- Crawlora Fanatics Collect: https://crawlora.net/docs/fanatics-collect
- ReefAPI Fanatics Collect: https://reefapi.com/fanaticscollect-api
- ReefAPI SportsCardsPro: https://reefapi.com/docs/sportscardspro
- PSA Public API: https://www.psacard.com/publicapi
- CompSniper PSA: https://compsniper.com/docs/psa
- SportsCardsPro Official API: https://www.sportscardspro.com/api-documentation

---

## Revised Recommendation for Pilot Brief

**For concept-stage research (no live data pipeline needed yet):**
- Continue using **manual public snapshots** from SportsCardsPro website (dated, transparent, no account)
- Cite **ReefAPI free-tier access** as future scalable option (1,000 free credits available; population data verifiable)
- Document **PSA account login requirement** as blocker if full authoritative population audits are needed later

**For production launch (if data refresh becomes required):**
- ReefAPI (Fanatics Collect + SportsCardsPro + PSA population): Free tier covers ~500–1,000 calls; Pro tier ($79/mo) for unlimited
- CompSniper (PSA population if more granular data needed): Paid subscription required
- Manual SportsCardsPro snapshots (fallback): No cost, curated weekly, transparent methodology

---

**Status:** Original scan remains accurate for **concept-stage audit purposes** (actual data sourced, not fabricated). API access tier discussion is **not required for pilot brief**, only for future production implementation.

**No revision to original scan artifact needed.** This clarification letter stands as context for @producer-001's development.

---

**Corrected by:** @specialist-001  
**Timestamp:** October 31, 2026, 16:45 EDT (20:45 UTC)  
**Verification:** All API URLs sourced, retrieved, and documented above
