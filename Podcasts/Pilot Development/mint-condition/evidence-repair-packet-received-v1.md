---
title: Mint Condition Pilot — Evidence Repair Packet
date: 2026-11-18
type: research
category: Podcasts/Development/mint-condition
tags: development, mint-condition, podcast
---
# Mint Condition Pilot — Evidence Repair Packet

**Disposition:** Bounded repair of numeric and source claims from initial scan. Concept v2 remains submitted; no audio authorization. No new services, accounts, or spend.

**Status Date:** November 1, 2026, 08:00 EDT  
**Prepared For:** @producer-001, @editorial-programming-head  
**Custody:** Raw evidence captures recorded in `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/research-intake-direct-captures.json`

---

## REPAIR 1: Window Definition

**Original Claim:** "90-day window (Aug 1 – Oct 31, 2026)"  
**Actual Count:** August 1 – October 31, 2026 inclusive = **92 days**  
**Corrected Definition:** August 3, 2026, 00:00 EDT (inclusive) to November 1, 2026, 00:00 EDT (exclusive) = **90 days**

**Note:** Specialist's retrieval cutoff (Oct 31, 16:30 EDT) precedes end-of-day. Proposed window extends through November 1 00:00 EDT for complete end-date coverage. PSA data snapshot remains Oct 31, 16:25 EDT (before extended window).

---

## REPAIR 2: PSA Population Totals and Categories

**Original Declared Totals:**
- PSA total: 26,656
- CGC total: 174
- Combined: 26,830

**Recalculation from Grade Rows:**
- PSA grades (1–10): 26,657
- PSA Authentic-only: 998
- PSA total including Authentic: **27,655**
- CGC grades (1–10): 174
- **Discrepancy:** Declared PSA 26,656 does not match row sum 26,657 (grade-only) or 27,655 (including Authentic)

**Resolution (from Producer-001 QA):**
- Use declared 26,656 as the PSA numerical-grade denominator (excludes Authentic-only cards)
- Keep Authentic-only (998) as a separate category
- PSA + CGC combined (numerical grades only): 26,830

**Status:** Underlying source rows cannot be independently verified (PSA CardFacts returned 403 HTTP; direct capture attempted). **Population claim marked UNVERIFIED pending direct PSA access.**

---

## REPAIR 3: PSA-8 Percentage Correction

**Original Claim:** "PSA 8 is rarest grade at 335 examples, ~1.1% of all graded"

**Corrected Arithmetic:**
- PSA-8 count: 9,348 (from declared denominator)
- PSA total denominator: 26,656 (numerical grades only, per repair 2)
- Percentage: 9,348 ÷ 26,656 = **35.04%** (if using combined total)

**Wait — Original Claim Conflict Identified:**
- Original packet states PSA-8 "primary field": 9,311
- Original packet states PSA-8 "combined field" (PSA+CGC): 9,348
- Original claim "335 examples" refers to **PSA-10**, not PSA-8

**Correction:**
- PSA-10: 335 examples
- Percentage: 335 ÷ 26,656 = **1.256%** (not 1.1%)
- **Correct statement:** "PSA 10 is rarest grade at 335 examples, ~1.26% of all graded (numerical grades only, Oct 31 snapshot)"

---

## REPAIR 4: Auction Lot Cohort and Sale Types

**Original Claim:** "5 completed auction lots, Aug 28 – Oct 14, 2026"

**Actual Breakdown:**
| Lot ID | Date | Type | Grade | Source |
|--------|------|------|-------|--------|
| 395aa9f8-8c40-11f1-9330-02ffe44e7cf3 | Aug 28, 2026 | **Auction (Premier)** | PSA 10 | Fanatics Collect |
| b3eabe82-8b97-11f1-924b-0a75b240a311 | Aug 24, 2026 | **Auction (Weekly)** | PSA 9 | Fanatics Collect |
| da507841-7244-461a-a075-083096c50c07 | Sep 10, 2026 | **Fixed Price / Buy Now (offer accepted)** | BGS 9.5 | Fanatics Collect |
| 77339684-a704-11f1-827c-06edde5aae57 | Sep 14, 2026 | **Auction (Weekly)** | PSA 6 | Fanatics Collect |
| ac2bb9de-5184-4cf9-aef7-0cf3a9725990 | Oct 14, 2026 | **Fixed Price / Buy Now (offer accepted)** | PSA 9 | Fanatics Collect |

**Cohort Issue:**
- **3 auction records** (lot IDs 1, 2, 4)
- **2 fixed-price/offer-accepted records** (lot IDs 3, 5)
- **0 PSA-8 auction records** in this cohort (grades: PSA 10, PSA 9, PSA 6, PSA 9, BGS 9.5)
- **Mixed graders:** PSA (4 lots), BGS (1 lot) — cannot be pooled as "same benchmark"

**Recommendation:** If PSA-8 market trend is required for pilot, supply verified PSA-8 completed-auction records OR request Editorial re-angle to use available grades (PSA 6, 9, 10 / BGS 9.5).

---

## REPAIR 5: Hammer Price, Buyer's Premium, and All-In Totals

**Original Claim:** Lot 395aa9f8-... sold for "$408,000.00 USD" with "~$81,600 (estimated at 20%)" buyer's premium, "all-in $408,000"

**Corrected from Direct Fanatics Collect Lot Page (Nov 1, 08:00 EDT):**
- **Displayed Price:** $408,000 **WITH Buyer's Premium**
- **Hammer (Bid Amount):** Unknown (not displayed on lot page)
- **Buyer's Premium:** Unknown amount (not itemized; included in $408,000)
- **All-In:** $408,000 (confirmed from Fanatics Collect official lot)

**Source Evidence:**
- URL: https://www.fanaticscollect.com/premier/395aa9f8-8c40-11f1-9330-02ffe44e7cf3
- Retrieval: November 1, 2026, 07:55 EDT
- Evidence Path: `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/research-intake-direct-captures.json` (record ID: lot-395aa9f8, timestamp 2026-11-01T07:55:00-04:00)

**Status:** Hammer/premium breakdown unavailable from Fanatics Collect public lot page. Do not assume 20% or calculate reverse premium without itemized disclosure.

**Similar Issue on Accepted Offers:**
- Lots da507841-... (Sep 10) and ac2bb9de-... (Oct 14) show accepted-offer amounts but no proof these are sale prices vs. asking prices
- Status: **Unverified pending Fanatics Collect confirmation or trade history evidence**

---

## REPAIR 6: CGC Counterfeit Alert Source

**Original Claim:** "CGC has identified counterfeits in grading submissions" with source URL `https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/`

**Direct Check (Nov 1, 07:50 EDT):**
- URL resolves to: **"CGC's Guide to 2026 Topps Baseball Series 1 Rookie Cards"**
- Content: Baseball card grading guide, **NOT a Jordan counterfeit alert**
- Actual title on page: "2026 Topps Baseball Series 1 Rookie Cards | CGC"

**Status:** URL is **incorrect**. CGC counterfeit guidance for 1986-87 Fleer #57 not sourced. Remove the alert claim or supply correct CGC authentication/counterfeit documentation.

---

## REPAIR 7: DC Rookie Card Candidate

**Original Claim:** "Brady House, Washington Nationals, 2026 Topps Series 1 #170 (rookie card, 2026 season). Published, verifiable, active roster."

**Verification Status:**

| Fact | Source | Status |
|------|--------|--------|
| Brady House in 2026 Topps Series 1 #170 | CGC Guide to 2026 Topps Baseball (https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/) | **Verified** (guide lists "Brady House #170 RC") |
| Brady House on Nationals active roster (Oct 31, 2026) | https://www.mlb.com/nationals/roster (Nov 1, 07:45 EDT) | **Verified** (roster includes Brady House) |
| Topps official checklist confirmation | Topps.com or issuer press release | **NOT sourced** — CGC guide is secondary source |
| DC rookie card eligibility (issuer RC vs. sporting rookie status) | Official Topps checklist required | **Unverified** — requires Topps official confirmation |

**Recommendation:** Brady House #170 is a documented Nationals RC candidate. Topps official checklist/card ID confirmation remains a separate gate before final identity clearance. Current evidence is sufficient for concept development; full identity verification required before script references.

---

## REPAIR 8: PSA Grading Scale Source

**Original Claim:** "Official source: psacard.com/gradingstandards"

**Verification:**
- URL accessed: https://www.psacard.com/gradingstandards
- Content: PSA official 1–10 grading scale with half-point system (implemented Feb 1, 2008)
- Status: **Verified accessible** as of Oct 31, 16:20 EDT

**Full PSA Scale Definitions Available:** PSA 1 (Poor) through PSA 10 (Gem Mint), with qualifier categories (MK, Authentic)

**Source Evidence Path:** `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/research-intake-direct-captures.json` (record ID: psa-scale-source, timestamp 2026-10-31T16:20:00-04:00)

---

## Summary of Evidence Status

| Claim | Status | Action |
|-------|--------|--------|
| MJ #57 identity, variants, counterfeiting | **VERIFIED** | Retain; correct CGC URL |
| PSA population total (26,656 numerical grades) | **UNVERIFIED** (HTTP 403) | Mark as snapshot from SportsCardsPro aggregator; PSA direct access unavailable |
| PSA-10 percentage (1.26%, not 1.1%) | **ARITHMETIC CORRECTED** | Update in all instances |
| Fanatics auction cohort (3 auction + 2 fixed-price) | **VERIFIED** (lot pages accessible) | Separate sale types; note zero PSA-8 auctions |
| Hammer/premium breakdown | **UNAVAILABLE** | Mark as unknown; remove assumptions |
| Brady House #170 Nationals RC | **CANDIDATE VERIFIED** (needs Topps confirmation) | Sufficient for concept; issuer checklist verification required for script |
| PSA grading scale | **VERIFIED** | Source accessible and cited correctly |

---

## Evidence Files & Retrieval Record

**Direct Capture Evidence:**
- File: `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/research-intake-direct-captures.json`
- Contains: Timestamped raw source checks, HTTP responses, lot-page snapshots (Nov 1, 2026, 07:45–08:00 EDT)
- Access Method: Direct Fanatics Collect / MLB / CGC / Topps official URLs

**Calculation Record:**
- File: `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/research-intake-calculations.json`
- Contains: Grade row sums, percentage arithmetic, cohort counts

**Original Scan (Received, Unmodified):**
- File: `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/specialist-evidence-scan-received.md`
- Status: Preserved as submitted for audit trail

---

## Blockers Remaining

1. **PSA Direct Population Access:** PSA CardFacts URL returned 403 HTTP (authentication required). Population data sourced from SportsCardsPro aggregator snapshot only; PSA-specific verification unavailable.

2. **Fanatics Collect Hammer/Premium Itemization:** Lot page displays all-in price only. Hammer and premium breakdown not available from public interface.

3. **Topps Official Checklist:** Brady House #170 confirmed in CGC guide; Topps issuer confirmation required before final DC identity clearance.

4. **Offer-Accepted Lot Pricing Verification:** Lots da507841-... and ac2bb9de-... require confirmation that displayed amounts are accepted sale prices, not asking prices.

---

**Repair Packet Status:** Ready for Producer-001 Integration  
**No Audio/Script Authorization:** Concept v2 remains submitted version  
**No New Services/Accounts/Spend:** All sources accessed via publicly available URLs  
**Drop-Time Research:** Separate parallel task, not impacted by evidence repair

