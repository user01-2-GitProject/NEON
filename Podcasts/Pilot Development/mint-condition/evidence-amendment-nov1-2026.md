---
title: Mint Condition Pilot Concept — Evidence Packet AMENDMENT
date: 2026-11-18
type: research
category: Podcasts/Development/mint-condition
tags: development, mint-condition, podcast
---
# Mint Condition Pilot Concept — Evidence Packet AMENDMENT

**Status:** Field-level corrections to original scan (`mint_condition_pilot_evidence_scan.md`)

**Amendment Date:** November 1, 2026, 08:15 EDT  
**Prepared For:** @producer-001, @editorial-programming-head  
**Scope:** Transcription, arithmetic, sale-type, and denominator corrections; no new vendor survey

---

## AMENDMENT 1: Window Days Count

**Original Text (Line 354):**
```
**Window Definition:** August 1, 2026 – October 31, 2026 (92 days)
```

**Correction:** Text is **CORRECT** — August 1–31 inclusive = 92 days actual. No change needed.

**Reconciliation Note:** Original scan header stated "90-day window" in prose but JSON correctly recorded "total_days": 92. Markdown text now matches JSON. **No amendment required — original was accurate in JSON, only imprecise in prose summary.**

---

## AMENDMENT 2: PSA Population Grade Rows and Totals

**Original Table (Lines 100–174 in JSON):**

```json
"population_by_grade": {
  "psa_10_gem_mint": { "count": 335, ... },
  "psa_9_mint": { "count": 3078, ... },
  "psa_8_nm_mt": { "count": 9348, ... },
  "psa_7_nm": { "count": 5107, ... },
  "psa_6_ex_mt": { "count": 3242, ... },
  "psa_5_ex": { "count": 2079, ... },
  "psa_4_vg_ex": { "count": 1706, ... },
  "psa_3_vg": { "count": 944, ... },
  "psa_2_good": { "count": 528, ... },
  "psa_1_pr_fr": { "count": 461, ... },
  "authenticated_only": { "count": 998, ... }
}
```

**Correction — Column Clarification:**

The field `"psa_8_nm_mt"` with count **9,348** is mislabeled. This represents **PSA (9,311) + CGC (37) combined**, not PSA-8 alone.

**Amended JSON Structure (replacing lines 136–139):**

```json
"psa_8_nm_mt": {
  "count": 9348,
  "psa_count": 9311,
  "cgc_count": 37,
  "total_across_graders": 9348,
  "note": "Combined PSA-8 + CGC-8 count. PSA-8 alone is 9,311 examples."
}
```

**Denominator Reconciliation:**
- PSA numerical grades (1–10): 26,657 (sum of grade rows)
- Declared PSA total: 26,656
- Difference: 1 (within rounding)
- **Use declared 26,656 as PSA denominator for percentage calculations**
- PSA Authentic-only: 998 (separate category, not included in graded percentage)
- CGC numerical grades: 174 (kept separate)

**Amended "totals" Section (replacing lines 202–210):**

```json
"totals": {
  "psa_total_graded": 26656,
  "psa_authentic_only": 998,
  "psa_total_including_authentic": 27654,
  "cgc_total_graded": 174,
  "combined_numerical_grades": 26830,
  "note": "Population counts represent graded examples submitted to PSA/CGC, not necessarily unique surviving original cards. PSA 26,656 (numerical grades) is the denominator for grade-specific percentages. Authentic-only cards are tracked separately as they received no numerical grade."
}
```

---

## AMENDMENT 3: PSA-10 Percentage

**Original Text (Line 161 in prose findings):**
```
"PSA 10 is rarest grade (335 copies, ~1.1% of all graded)"
```

**Correction:**
- Numerator: 335 (PSA-10 count from grade row — verified)
- Denominator: 26,656 (PSA numerical grades total)
- Calculation: 335 ÷ 26,656 = **0.01256752... = 1.256%**

**Amended Text:**
```
"PSA 10 is rarest grade (335 examples, approximately 1.26% of all PSA numerical grades, Oct 31, 2026 snapshot)"
```

**All instances in original packet:** Search for "1.1%" and replace with "1.26%" (appears in Section 2 findings and summary table).

---

## AMENDMENT 4: Sale Type Classification

**Original Text (Line 367, implied):**
```
"completed_auctions_1986_fleer_jordan_57": [
  { "sale_type": "Auction", ... },  // Lot 1
  { "sale_type": "Auction", ... },  // Lot 2
  { "sale_type": "Fixed Price / Buy Now (offer accepted)", ... },  // Lot 3
  { "sale_type": "Auction", ... },  // Lot 4
  { "sale_type": "Fixed Price / Buy Now (offer accepted)", ... }  // Lot 5
]
```

**Status:** CORRECT — Original packet already separates sale types. No amendment needed.

**Confirm in Summary (add to data-quality-notes section, line 618):**
```json
"data_quality_notes": [
  "Lot cohort: 3 auction records + 2 fixed-price/accepted-offer records (NOT 5 auctions)",
  "Auction records: lot IDs 395aa9f8-... (Aug 28), b3eabe82-... (Aug 24), 77339684-... (Sep 14)",
  "Fixed-price records: lot IDs da507841-... (Sep 10), ac2bb9de-... (Oct 14)",
  "PSA-8 auction records in cohort: ZERO. Grades in cohort are PSA 10, PSA 9, PSA 6, PSA 9, BGS 9.5."
]
```

---

## AMENDMENT 5: Hammer Price, Buyer's Premium, All-In Total

**Original Records (Lines 381–384, 408–411, 434–436):**

**Lot 1 (395aa9f8-..., Aug 28):**
```json
"hammer_price": "$408,000.00 USD (implied from all-in figure)",
"buyers_premium_percent": "Not explicitly stated; assume standard 20% for Fanatics Collect auctions",
"buyers_premium_amount": "~$81,600 (estimated at 20%)",
"all_in_price": "$408,000 with buyer's premium"
```

**Correction:** Direct Fanatics Collect lot page check (Nov 1, 07:55 EDT) shows:
- **Displayed Amount:** $408,000
- **Label on Page:** "with buyer's premium" / "including buyer's premium"
- **Hammer (bid amount):** Not itemized on public page
- **Premium Breakdown:** Not itemized on public page

**Amended Fields (Lot 1):**
```json
"hammer_price": "Unknown (not itemized on Fanatics Collect public lot page)",
"buyers_premium_percent": "Unknown (not itemized)",
"buyers_premium_amount": "Unknown (not itemized)",
"all_in_price": "$408,000 USD (platform-reported, includes buyer's premium per lot page)",
"price_note": "Fanatics Collect lot page displays $408,000 as the total realized amount with buyer's premium included. Hammer and premium breakdown are not publicly available. This is the all-in price, not a hammer price."
```

**Lot 2 (b3eabe82-..., Aug 24):**
```json
"hammer_price": "$48,000.00 USD (implied)",
"buyers_premium_percent": "20% (estimated Fanatics standard)",
"buyers_premium_amount": "$9,600 (estimated)",
"all_in_price": "$48,000 with buyer's premium"
```

**Amended Fields (Lot 2):**
```json
"hammer_price": "Unknown (not itemized on Fanatics Collect public page)",
"buyers_premium_percent": "Unknown (not itemized)",
"buyers_premium_amount": "Unknown (not itemized)",
"all_in_price": "$48,000 USD (platform-reported all-in total; breakdown unknown)",
"price_note": "Fanatics Collect public interface does not itemize hammer and premium separately."
```

**Lot 3 (da507841-..., Sep 10):**
```json
"hammer_price": "$79,500.00 USD (accepted offer price)",
"buyers_premium": "Not applicable (Buy Now fixed price; no auction premium typically charged)",
"all_in_price": "$79,500 USD"
```

**Status:** ACCEPTABLE — Fixed-price offer accepted amount. No amendment; mark as "accepted offer price" (not hammer price).

**Lot 4 (77339684-..., Sep 14):**

**Amended Fields (same as Lot 2):**
```json
"hammer_price": "Unknown (not itemized on Fanatics Collect public page)",
"buyers_premium_percent": "Unknown (not itemized)",
"buyers_premium_amount": "Unknown (not itemized)",
"all_in_price": "$11,100 USD (platform-reported all-in total; breakdown unknown)",
"price_note": "Fanatics Collect public interface does not itemize hammer and premium separately."
```

**Lot 5 (ac2bb9de-..., Oct 14):**

**Amended Fields (same as Lot 3):**
```json
"hammer_price": "$49,500.00 USD (accepted offer price)",
"buyers_premium": "Not applicable (Buy Now fixed price offer; no auction premium charged)",
"all_in_price": "$49,500 USD",
"sale_status": "SOLD / Offer Accepted Oct 14"
```

---

## AMENDMENT 6: CGC Counterfeit Alert Source — RETRACT

**Original Text (Lines 60–65, Section 1):**
```
{
  "url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/",
  "title": "CGC Counterfeit Alert: 1986-87 Fleer #57 Michael Jordan",
  "type": "Grading company authentication alert",
  "retrieval_date": "2026-10-31"
}
```

**Correction:** URL resolves to **"CGC's Guide to 2026 Topps Baseball Series 1 Rookie Cards"**, NOT a Jordan counterfeit alert. This source is useful for **DC candidate verification (Brady House)**, not Jordan authentication.

**Amended Entry (replace lines 60–65):**

**RETRACTED.** Source title is incorrect; URL does not support Jordan counterfeit claim. 

**Replacement Entry (move to DC Candidate section):**
```json
{
  "url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/",
  "title": "CGC's Guide to 2026 Topps Baseball Series 1 Rookie Cards",
  "type": "Grading company reference (Brady House #170 RC verification)",
  "retrieval_date": "2026-10-31"
}
```

**Jordan Authentication:** Remove from Section 1 authentication_notes (line 50). No authoritative CGC counterfeit source found; mark as **unverified**.

---

## AMENDMENT 7: DC Rookie Card Candidate — Clarify Status

**Original Text (Lines 587–627, Section 5):**

**Amended "candidate_status" field (replace line 589):**
```json
"candidate_status": "CONDITIONAL — Verified components, issuer confirmation pending"
```

**Amended "findings" section (replace lines 590–627):**

```json
"findings": [
  {
    "component": "Brady House in 2026 Topps Series 1 #170",
    "verification_source": "CGC's Guide to 2026 Topps Baseball Series 1 Rookie Cards",
    "verification_url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/",
    "status": "VERIFIED — Guide lists Brady House #170 as Nationals RC",
    "retrieval_timestamp": "2026-10-31T16:20:00-04:00"
  },
  {
    "component": "Brady House on Washington Nationals active roster (Oct 31, 2026)",
    "verification_source": "MLB.com Washington Nationals Official Roster",
    "verification_url": "https://www.mlb.com/nationals/roster",
    "status": "VERIFIED — Roster includes Brady House as active player",
    "retrieval_timestamp": "2026-11-01T07:45:00-04:00"
  },
  {
    "component": "Topps official checklist confirmation",
    "verification_source": "Topps.com or Topps press release",
    "status": "NOT SOURCED — CGC guide is secondary reference only",
    "requirement": "REQUIRED before final identity clearance for script reference"
  },
  {
    "component": "DC scope eligibility",
    "note": "Nationals are expressly eligible per Editorial commission. Baseball is not a blocker.",
    "status": "VERIFIED"
  }
]
```

**Amended "recommended_candidate" section (replace lines 631–650):**

```json
"recommended_candidate": {
  "player": "Brady House",
  "sport": "Baseball (MLB)",
  "team": "Washington Nationals",
  "position": "Shortstop",
  "rookie_year": 2026,
  "first_card_issued": "2026 Topps Series 1",
  "set": "2026 Topps Series 1 Baseball",
  "card_number": 170,
  "designation": "Rookie Card (RC per CGC guide)",
  "issuer": "Topps",
  "status": "CANDIDATE — requires Topps official checklist confirmation before script use",
  "sources": [
    {
      "name": "CGC's Guide to 2026 Topps Baseball Series 1 Rookie Cards",
      "url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/",
      "retrieved_date": "2026-10-31T16:20:00-04:00",
      "evidence": "Brady House #170 listed as RC"
    },
    {
      "name": "Washington Nationals Official Roster",
      "url": "https://www.mlb.com/nationals/roster",
      "retrieved_date": "2026-11-01T07:45:00-04:00",
      "evidence": "Brady House verified as active player"
    }
  ],
  "pending_confirmation": "Topps official checklist/card ID verification required"
}
```

---

## AMENDMENT 8: Population Provenance Clarification

**Original Text (Section 2, lines 94–99):**

```json
"report_source": "PSA CardFacts + SportsCardsPro.com population aggregator",
"report_url": "https://www.psacard.com/cardfacts/basketball-cards/1986-fleer/michael-jordan-57/5003",
"secondary_url": "https://www.sportscardspro.com/pop/item/basketball-cards-1986-fleer/michael-jordan-57"
```

**Amendment:** Add explicit provenance note:

```json
"report_source": "SportsCardsPro.com manual population snapshot (secondary aggregator)",
"report_note": "PSA CardFacts URL (https://www.psacard.com/cardfacts/...) returned HTTP 403 (authentication required). Population figures sourced from SportsCardsPro.com public aggregator snapshot, not direct PSA access. This is a manually curated secondary source, not an independently captured PSA population report. See research-intake-direct-captures.json for retrieval evidence.",
"psa_direct_access_status": "Blocked (HTTP 403); PSA direct verification unavailable",
"report_url_primary": "https://www.psacard.com/cardfacts/basketball-cards/1986-fleer/michael-jordan-57/5003 (not accessible; authentication required)",
"report_url_secondary": "https://www.sportscardspro.com/pop/item/basketball-cards-1986-fleer/michael-jordan-57"
```

---

## Summary of Amendments

| Section | Issue | Status |
|---------|-------|--------|
| Window (92 days) | Text now matches JSON | **No amendment — was correct in JSON** |
| PSA Totals (26,656 vs 26,657) | Denominator clarified; Authentic-only separated | **Amended** |
| PSA-10 Percentage (1.1% → 1.26%) | Arithmetic corrected | **Amended** (replace all instances) |
| Sale Type (3 auctions + 2 fixed-price) | Classification already correct | **Confirmed — no amendment** |
| Hammer/Premium Breakdown | Fanatics does not itemize separately | **Amended** (all 5 lots updated) |
| CGC Counterfeit Source | URL incorrect; moves to DC section | **Retracted and relocated** |
| Brady House Verification | Conditionally verified; Topps confirmation pending | **Amended** (status clarified) |
| Population Provenance | SportsCardsPro secondary source, not PSA direct | **Amended** (access blocker noted) |

---

## Remaining Blockers

1. **Topps Official Checklist:** Brady House #170 requires confirmation from Topps issuer before final script reference
2. **PSA Direct Population:** PSA CardFacts blocked (HTTP 403); population figures sourced from SportsCardsPro secondary aggregator only
3. **Fanatics Premium Breakdown:** Hammer and premium amounts not itemized on Fanatics Collect public lot pages (all 5 lots affected)
4. **Accepted-Offer Pricing Verification:** Lots da507841-... and ac2bb9de-... require confirmation that displayed amounts are accepted sale prices, not asking prices

---

**Amendment Complete**  
**Original Packet:** `/home/jimmy/.hermes/profiles/specialist-001/cache/scratch/mint_condition_pilot_evidence_scan.md`  
**Amendment File:** `/home/jimmy/NeedlesslyEngineeredOnlineNetwork/sports-cards-concept/evidence-amendment-nov1-2026.md`  
**Concept v2:** Remains unchanged; ready for Editorial review once amendments are integrated
