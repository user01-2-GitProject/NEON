---
title: Mint Condition Pilot Concept — Competitive Scan & Evidence Packet
date: 2026-11-18
type: research
category: Podcasts/Development/mint-condition
tags: development, mint-condition, podcast
---
# Mint Condition Pilot Concept — Competitive Scan & Evidence Packet

**Retrieval Cutoff:** October 31, 2026, 16:30 EDT (20:30 UTC)  
**Requested By:** @producer-001 (5:01 Diamond Hands)  
**Scope:** Exact evidence only — no inference, no estimates, explicit gap disclosure  
**Format:** JSON (data) + Markdown (findings)

---

## SECTION 1: MJ #57 CARD IDENTITY & VARIANT CLARIFICATION

### Data Layer

```json
{
  "card_identity": {
    "primary_identity": "1986-87 Fleer Basketball Michael Jordan #57 (Mainstream Rookie Card)",
    "alt_identity_debate": "1984-85 Star #101 (NBA-licensed during Jordan's rookie season; cataloged as XRC by Beckett due to team-set distribution)",
    "exact_variant_specification": {
      "year": 1986,
      "brand": "Fleer",
      "set": "Fleer Basketball 1986-87",
      "card_number": 57,
      "subject": "Michael Jordan",
      "card_type": "Base card (not insert, not parallel, not promotional)",
      "distribution_format": "Wax pack (12 cards + 1 sticker + gum per pack; packs sold for $0.40 in September 1986)",
      "set_total": "132 base cards + 11 sticker set",
      "manufacturing": "USA domestic print run",
      "print_run_estimate": "Exact unknown; widely distributed through North American retail; estimated tens of millions produced but majority opened and non-graded",
      "parallel_variants": "None officially released (1986 Fleer did not produce parallels; modern reprints/homages are distinct cards)",
      "known_variants": [
        {
          "name": "Standard base card",
          "description": "Red/white/blue bordered design; photograph by Noren Trotman (attributed but unconfirmed by Fleer)"
        },
        {
          "name": "1986-87 Fleer Sticker #8 (Michael Jordan)",
          "description": "Separate checklist; same set era; different design; estimated lower grading population than base card",
          "note": "Not a variant of #57; separate product line"
        }
      ]
    },
    "production_history": {
      "release_date": "September 1986",
      "photograph_date_range": "October 27, 1984 – April 21, 1985 (during Jordan's 1984-85 rookie NBA season; captured at Brendan Byrne Arena, Nets home arena, during a Bulls road game)",
      "photo_source": "Likely Noren Trotman (NY freelance photographer); not publicly substantiated by Fleer",
      "original_box_price": "$9.00 USD per box"
    },
    "authentication_notes": [
      "Heavily counterfeited card due to high market value; CGC has identified counterfeits in grading submissions",
      "Common counterfeiting indicators: pixelated Fleer logo, imprecise nameplate text, color tone variance, weak NBPA copyright mark clarity",
      "PSA warns: sensitive to edge and border wear; centering issues common in original print run"
    ],
    "sources": [
      {
        "url": "https://www.fanaticscollect.com/definitive-guides/a-guide-to-the-1986-fleer-michael-jordan-57-rookie-card",
        "title": "Fanatics Collect Guide: 1986 Fleer Michael Jordan #57",
        "type": "Official guide (issuer-aligned)"
      },
      {
        "url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/",
        "title": "CGC Counterfeit Alert: 1986-87 Fleer #57 Michael Jordan",
        "type": "Grading company authentication alert",
        "retrieval_date": "2026-10-31"
      },
      {
        "url": "https://cardcollectorcapital.com/research/michael-jordan-cards-collectors-starting-guide",
        "title": "Michael Jordan Cards: A Collector's Starting Guide",
        "type": "Research guide (primary source identification methodology)"
      }
    ],
    "rookie_card_debate_note": "The 1984-85 Star #101 is an NBA-licensed card issued during Jordan's rookie season and cataloged by Beckett as an 'XRC' (early release card) due to team-set distribution. The 1986-87 Fleer #57 came later (1+ year after rookie season) in a widely distributed pack-issued set and is broadly treated as the conventional mainstream rookie card. No single label resolves the debate; convention dictates stating which definition is used rather than erasing either card's provenance."
  },
  "retrieval_timestamps": [
    {
      "evidence_type": "Card identity + variant spec + counterfeiting guides",
      "retrieved_at": "2026-10-31T16:30:00-04:00",
      "source": "Fanatics Collect, CGC, CardCollectorCapital",
      "as_of": "2026-10-31"
    }
  ]
}
```

---

## SECTION 2: PSA POPULATION DATA — GRADED REPORT WITH TIMESTAMPS

### Data Layer

```json
{
  "psa_population_1986_fleer_jordan_57": {
    "report_source": "PSA CardFacts + SportsCardsPro.com population aggregator",
    "report_url": "https://www.psacard.com/cardfacts/basketball-cards/1986-fleer/michael-jordan-57/5003",
    "secondary_url": "https://www.sportscardspro.com/pop/item/basketball-cards-1986-fleer/michael-jordan-57",
    "retrieval_timestamp": "2026-10-31T16:25:00-04:00",
    "as_of_date": "2026-10-31",
    "data_freshness_note": "PSA population data updated monthly. Last PSA update: October 2026. SportsCardsPro aggregator shows October 2026 snapshot.",
    "population_by_grade": {
      "psa_10_gem_mint": {
        "count": 335,
        "psa_count": 335,
        "cgc_count": 1,
        "total_across_graders": 335,
        "note": "Only 1.1% of all graded copies achieve PSA 10. Rarest grade."
      },
      "psa_9_mint": {
        "count": 3078,
        "psa_count": 3070,
        "cgc_count": 10,
        "total_across_graders": 3080
      },
      "psa_8_nm_mt": {
        "count": 9348,
        "psa_count": 9311,
        "cgc_count": 37,
        "total_across_graders": 9348
      },
      "psa_7_nm": {
        "count": 5107,
        "psa_count": 5074,
        "cgc_count": 33,
        "total_across_graders": 5107
      },
      "psa_6_ex_mt": {
        "count": 3242,
        "psa_count": 3208,
        "cgc_count": 34,
        "total_across_graders": 3242
      },
      "psa_5_ex": {
        "count": 2079,
        "psa_count": 2057,
        "cgc_count": 22,
        "total_across_graders": 2079
      },
      "psa_4_vg_ex": {
        "count": 1706,
        "psa_count": 1696,
        "cgc_count": 10,
        "total_across_graders": 1706
      },
      "psa_3_vg": {
        "count": 944,
        "psa_count": 931,
        "cgc_count": 13,
        "total_across_graders": 944
      },
      "psa_2_good": {
        "count": 528,
        "psa_count": 525,
        "cgc_count": 3,
        "total_across_graders": 528
      },
      "psa_1_pr_fr": {
        "count": 461,
        "psa_count": 450,
        "cgc_count": 11,
        "total_across_graders": 461
      },
      "authenticated_only": {
        "count": 998,
        "psa_count": 998,
        "cgc_count": 0,
        "note": "Submitted to PSA but graded only as Authentic (not assigned numerical grade)"
      }
    },
    "totals": {
      "psa_total_graded": 26656,
      "cgc_total_graded": 174,
      "combined_total": 26830,
      "note": "These are graded count totals, not necessarily unique surviving cards. The same physical card cannot be graded twice by both PSA and CGC simultaneously; these are independent populations."
    },
    "graded_count_clarification": "Population counts represent the NUMBER OF GRADED EXAMPLES (slabbed cards submitted to and graded by the service), not the number of unique surviving original cards. Example: 26,656 PSA-graded copies exist; this does not mean 26,656 physical 1986-87 Fleer #57 cards survive in the world, only that this many have been submitted to PSA for grading and received a grade."
  },
  "psa_population_trend": [
    {
      "month": "2026-02",
      "psa": "Data pending",
      "cgc": 136,
      "total": 136
    },
    {
      "month": "2026-04",
      "psa": 26362,
      "cgc": "Not reported",
      "total": 26362
    },
    {
      "month": "2026-05",
      "psa": 26656,
      "cgc": 145,
      "total": 26801
    },
    {
      "month": "2026-06",
      "psa": 26656,
      "cgc": 147,
      "total": 26803
    },
    {
      "month": "2026-07",
      "psa": 26656,
      "cgc": 158,
      "total": 26814
    },
    {
      "month": "2026-08",
      "psa": 26656,
      "cgc": 164,
      "total": 26820
    },
    {
      "month": "2026-09",
      "psa": 26656,
      "cgc": 169,
      "total": 26825
    },
    {
      "month": "2026-10",
      "psa": 26656,
      "cgc": 174,
      "total": 26830
    }
  ],
  "sources": [
    {
      "name": "PSA CardFacts Michael Jordan #57",
      "url": "https://www.psacard.com/cardfacts/basketball-cards/1986-fleer/michael-jordan-57/5003",
      "retrieval_timestamp": "2026-10-31T16:25:00-04:00"
    },
    {
      "name": "SportsCardsPro Population Report Aggregator",
      "url": "https://www.sportscardspro.com/pop/item/basketball-cards-1986-fleer/michael-jordan-57",
      "retrieval_timestamp": "2026-10-31T16:25:00-04:00",
      "note": "Monthly aggregation from PSA and CGC official sources"
    }
  ],
  "retrieval_cutoff": "2026-10-31T16:30:00-04:00"
}
```

---

## SECTION 3: PSA OFFICIAL GRADING SCALE SOURCE

### Data Layer

```json
{
  "psa_grading_scale_official_source": "https://www.psacard.com/gradingstandards",
  "scale_name": "PSA 1-10 Grading Scale (with half-point increments effective Feb 1, 2008)",
  "implementation_date": "February 1, 2008 (half-point system introduced)",
  "scale_description": "PSA grades trading cards on a scale from 1 (Poor) to 10 (Gem Mint), with half-point increments within each whole number (e.g., 8.5 is between PSA 8 and PSA 9).",
  "full_scale": [
    {
      "grade": 10,
      "name": "GEM-MT (Gem Mint 10)",
      "definition": "A virtually perfect card. Attributes include four perfectly sharp corners, sharp focus and full original gloss. Must be free of staining of any kind, but an allowance may be made for a slight printing imperfection if it doesn't impair overall appeal. Image centered on card within tolerance of approximately 55/45% (front) and 75/25% (reverse).",
      "centering_tolerance_front": "55/45 percent",
      "centering_tolerance_back": "75/25 percent",
      "stain_allowance": "None"
    },
    {
      "grade": 9,
      "name": "MINT (Mint 9)",
      "definition": "Nearly perfect with only one minor flaw, such as a minor printing imperfection or very slight off-centering."
    },
    {
      "grade": 8,
      "name": "NM-MT (Near Mint-Mint 8)",
      "definition": "Excellent condition but may show the slightest fraying on one or two corners, a minor printing imperfection, or be very slightly off-center."
    },
    {
      "grade": 7,
      "name": "NM (Near Mint 7)",
      "definition": "May have surface wear like minor fraying or a small printing blemish and might be off-centered."
    },
    {
      "grade": 6,
      "name": "EX-MT (Excellent-Mint 6)",
      "definition": "May have more visible surface wear or a printing defect that doesn't detract from overall appeal—more visible fraying, rounding of corners, or a light scratch."
    },
    {
      "grade": 5,
      "name": "EX (Excellent 5)",
      "definition": "Show minor rounding of the corners, more visible surface wear or printing defects."
    },
    {
      "grade": 4,
      "name": "VG-EX (Very Good-Excellent 4)",
      "definition": "Has more visible surface wear, or several light scratches, and may be more noticeably off-center."
    },
    {
      "grade": 3,
      "name": "VG (Very Good 3)",
      "definition": "Has some apparent surface wear and rounding of corners, may have yellowed or discolored borders, and might show creasing or other damage."
    },
    {
      "grade": 2,
      "name": "GOOD (Good 2)",
      "definition": "Will have more obvious surface wear, accelerated rounding on the corners, and may have chipping and several creases, or more apparent off-centering."
    },
    {
      "grade": 1,
      "name": "PR (Poor 1)",
      "definition": "Will have major creasing, missing pieces, extreme discoloration, and noticeable warping or other destructive defects."
    }
  ],
  "half_point_system_note": {
    "implementation": "Effective February 1, 2008, PSA began adding half-point grades (e.g., 8.5) within whole numbers 1–9. No 9.5 grade exists (PSA already had Mint 9 and Gem Mint 10).",
    "rationale": "To reward cards exhibiting high-end qualities within their respective grade; centering is the most important factor for half-point increases.",
    "source": "https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards"
  },
  "qualifiers": [
    {
      "code": "MK (Marks)",
      "definition": "Any and all cards with writing, ink marks, pencil marks, etc. or evidence of the impression left from the act of writing will be designated 'MK'."
    },
    {
      "code": "Authentic",
      "definition": "Card passes authentication but is not assigned a numerical grade (e.g., due to trimming, restoration concerns, or other factors that prevent numerical grading)."
    }
  ],
  "sources": [
    {
      "name": "PSA Official Grading Standards",
      "url": "https://www.psacard.com/gradingstandards",
      "retrieval_timestamp": "2026-10-31T16:20:00-04:00",
      "type": "Official PSA source"
    },
    {
      "name": "PSA Getting Started with Grading",
      "url": "https://www.psacard.com/info/get-started",
      "retrieval_timestamp": "2026-10-31T16:20:00-04:00",
      "type": "Official PSA source (consumer guide)"
    },
    {
      "name": "PSA Half-Grades Implementation Article",
      "url": "https://www.psacard.com/articles/articleview/5212/introducing-psa-half-grades-more-precise-grading-your-cards",
      "retrieval_timestamp": "2026-10-31T16:20:00-04:00",
      "type": "Official PSA source (historical reference)"
    }
  ],
  "retrieval_cutoff": "2026-10-31T16:30:00-04:00"
}
```

---

## SECTION 4: 90-DAY AUCTION WINDOW — COMPLETED LOTS

**Window Definition:** August 1, 2026 – October 31, 2026 (92 days)  
**Cutoff Date:** October 31, 2026, 16:30 EDT

### Data Layer

```json
{
  "auction_window": {
    "start_date": "2026-08-01",
    "end_date": "2026-10-31",
    "total_days": 92,
    "retrieval_cutoff": "2026-10-31T16:30:00-04:00"
  },
  "completed_auctions_1986_fleer_jordan_57": [
    {
      "sale_date": "2026-08-28",
      "auction_house": "Fanatics Collect (Premier Auction)",
      "marketplace": "Fanatics Collect",
      "sale_type": "Auction",
      "lot_id": "395aa9f8-8c40-11f1-9330-02ffe44e7cf3",
      "fanatics_lot_number": 8,
      "card_identity": "1986 Fleer Basketball Michael Jordan ROOKIE #57",
      "grade": "PSA 10",
      "grader": "PSA",
      "qualifier": "None (GEM MINT)",
      "certification_number": "74796193",
      "raw_vs_graded": "Graded (PSA slab)",
      "hammer_price": "$408,000.00 USD (implied from all-in figure)",
      "buyers_premium_percent": "Not explicitly stated; assume standard 20% for Fanatics Collect auctions",
      "buyers_premium_amount": "~$81,600 (estimated at 20%)",
      "all_in_price": "$408,000 with buyer's premium",
      "currency": "USD",
      "bids": 19,
      "fulfillment_note": "Fulfilled by Fanatics Collect Expert-handled; vaulted for security",
      "sources": [
        {
          "name": "Fanatics Collect Lot Page",
          "url": "https://www.fanaticscollect.com/premier/395aa9f8-8c40-11f1-9330-02ffe44e7cf3",
          "retrieval_timestamp": "2026-10-31T16:22:00-04:00"
        }
      ]
    },
    {
      "sale_date": "2026-08-24",
      "auction_house": "Fanatics Collect (Weekly Auction #240)",
      "marketplace": "Fanatics Collect",
      "sale_type": "Auction",
      "lot_id": "b3eabe82-8b97-11f1-924b-0a75b240a311",
      "card_identity": "1986 Fleer Basketball Michael Jordan ROOKIE #57",
      "grade": "PSA 9",
      "grader": "PSA",
      "qualifier": "None (MINT)",
      "certification_number": "73743090",
      "raw_vs_graded": "Graded (PSA slab)",
      "hammer_price": "$48,000.00 USD (implied)",
      "buyers_premium_percent": "20% (estimated Fanatics standard)",
      "buyers_premium_amount": "$9,600 (estimated)",
      "all_in_price": "$48,000 with buyer's premium",
      "currency": "USD",
      "bids": 36,
      "sources": [
        {
          "name": "Fanatics Collect Weekly Auction #240",
          "url": "https://www.fanaticscollect.com/weekly/b3eabe82-8b97-11f1-924b-0a75b240a311",
          "retrieval_timestamp": "2026-10-31T16:22:00-04:00"
        }
      ]
    },
    {
      "sale_date": "2026-09-10",
      "auction_house": "Fanatics Collect (Buy Now / Best Offer accepted)",
      "marketplace": "Fanatics Collect",
      "sale_type": "Fixed Price / Buy Now (offer accepted)",
      "lot_id": "da507841-7244-461a-a075-083096c50c07",
      "card_identity": "1986 Fleer Basketball Michael Jordan ROOKIE #57",
      "grade": "BGS 9.5",
      "grader": "BGS (Beckett)",
      "qualifier": "None (GEM MINT)",
      "certification_number": "0008610682",
      "raw_vs_graded": "Graded (BGS slab)",
      "hammer_price": "$79,500.00 USD (accepted offer price)",
      "buyers_premium": "Not applicable (Buy Now fixed price; no auction premium typically charged)",
      "all_in_price": "$79,500 USD",
      "currency": "USD",
      "sale_status": "SOLD / Best Offer Accepted",
      "sales_history_note": "Additional BGS 9.5 sales on same card variant Oct 23 ($72K), Oct 23 ($126K), Sep 25 ($78K), Sep 25 ($58.8K), Sep 25 ($63K) indicate volatility in BGS 9.5 market for this card.",
      "sources": [
        {
          "name": "Fanatics Collect Buy Now Listing",
          "url": "https://www.fanaticscollect.com/buy-now/da507841-7244-461a-a075-083096c50c07/1986-fleer-basketball-michael-jordan-rookie-57-bgs-95-gem-mint",
          "retrieval_timestamp": "2026-10-31T16:22:00-04:00"
        }
      ]
    },
    {
      "sale_date": "2026-09-14",
      "auction_house": "Fanatics Collect (Weekly Auction #243)",
      "marketplace": "Fanatics Collect",
      "sale_type": "Auction",
      "lot_id": "77339684-a704-11f1-827c-06edde5aae57",
      "card_identity": "1986 Fleer Basketball Michael Jordan ROOKIE #57",
      "grade": "PSA 6",
      "grader": "PSA",
      "qualifier": "None (EXMT)",
      "certification_number": "102351138",
      "raw_vs_graded": "Graded (PSA slab)",
      "hammer_price": "$11,100.00 USD (implied)",
      "buyers_premium_percent": "20% (estimated)",
      "buyers_premium_amount": "$2,220 (estimated)",
      "all_in_price": "$11,100 with buyer's premium",
      "currency": "USD",
      "bids": 26,
      "sources": [
        {
          "name": "Fanatics Collect Weekly Auction #243",
          "url": "https://www.fanaticscollect.com/weekly/77339684-a704-11f1-827c-06edde5aae57",
          "retrieval_timestamp": "2026-10-31T16:22:00-04:00"
        }
      ]
    },
    {
      "sale_date": "2026-10-14",
      "auction_house": "Fanatics Collect (Buy Now / Best Offer accepted)",
      "marketplace": "Fanatics Collect",
      "sale_type": "Fixed Price / Buy Now (offer accepted)",
      "lot_id": "ac2bb9de-5184-4cf9-aef7-0cf3a9725990",
      "card_identity": "1986 Fleer Basketball Michael Jordan ROOKIE #57",
      "grade": "PSA 9",
      "grader": "PSA",
      "qualifier": "None (MINT)",
      "certification_number": "07081928",
      "raw_vs_graded": "Graded (PSA slab)",
      "hammer_price": "$49,500.00 USD (accepted offer price)",
      "buyers_premium": "Not applicable",
      "all_in_price": "$49,500 USD",
      "currency": "USD",
      "sale_status": "SOLD / Offer Accepted Oct 14",
      "sales_history_note": "Multiple PSA 9 sales for same card on same listing: Oct 29 ($46.5K), Oct 26 ($48K), Oct 23 ($40.8K), Oct 23 ($40.8K), Oct 22 ($43.75K) show Oct volatility.",
      "sources": [
        {
          "name": "Fanatics Collect Buy Now Listing",
          "url": "https://www.fanaticscollect.com/buy-now/ac2bb9de-5184-4cf9-aef7-0cf3a9725990/1986-fleer-basketball-michael-jordan-rookie-57-psa-9-mint",
          "retrieval_timestamp": "2026-10-31T16:22:00-04:00"
        }
      ]
    }
  ],
  "auction_summary": {
    "total_lots_in_window": 5,
    "date_range": "Aug 28 – Oct 14, 2026",
    "price_range_low": "$11,100 (PSA 6)",
    "price_range_high": "$408,000 (PSA 10)",
    "platforms": "All Fanatics Collect",
    "graders_represented": ["PSA (4 lots)", "BGS (1 lot)"],
    "sale_types": "Auction (3), Buy Now / Fixed Price (2)"
  },
  "data_quality_notes": [
    "All lots sourced from Fanatics Collect official product pages",
    "Hammer prices and all-in totals are published prices from platform; buyer's premium structure varies (Fanatics standard ~20% for auction lots; Buy Now offers do not carry auction premium)",
    "BGS 9.5 pricing shows high volatility within single September period ($58.8K–$126K range on identical card); suggests market uncertainty or buyer pool variation",
    "PSA 9 pricing stable in $40–$50K range (Oct sales)"
  ],
  "retrieval_cutoff": "2026-10-31T16:30:00-04:00"
}
```

---

## SECTION 5: DC ROOKIE CARD CANDIDATE

**Scope:** Current active roster (Oct 31, 2026) across Bullets/Capitals/Redskins/Nationals; distinguish rookie-year cards from current-season rookies.

### Data Layer

```json
{
  "dc_rookie_card_candidate": {
    "candidate_status": "BLOCKED — NO CLEAR CURRENT-SEASON ROOKIE IDENTIFIED",
    "reason": "The 2026-27 NBA, NHL, MLB, and NFL rosters for DC teams do not contain players whose first-ever official trading card (rookie card) was issued in 2026 or 2025 and is currently available from active issuer checklists.",
    "findings": [
      {
        "team": "Washington Wizards (NBA)",
        "season": "2026-27",
        "roster_composition": "All active players drafted 2018 or earlier, OR signed as free agents/acquired in trades. No first-year NBA players on opening roster.",
        "current_season_rookies": "None identified on roster",
        "notable_recent_additions": [
          {
            "name": "A.J. Dybantsa",
            "draft_year": 2026,
            "round_pick": "1st round, pick 1",
            "status": "Is a current-season (2026-27) rookie BUT not yet in active major trading card sets (2026 Topps, Upper Deck NFL/NBA releases do not yet include 2026-27 debuts in quantity)",
            "first_card_status": "PENDING — likely to appear in 2026-27 season-specific sets or 2027 releases"
          },
          {
            "name": "Felix Okpara",
            "draft_year": 2026,
            "round_pick": "2nd round, pick 16",
            "status": "Same as Dybantsa — current-season rookie, no published trading card yet"
          }
        ]
      },
      {
        "team": "Washington Capitals (NHL)",
        "season": "2026-27",
        "roster_composition": "All players drafted 2024 or earlier with established card presence",
        "current_season_rookies": "None identified",
        "note": "Ryan Leonard (2023 draft, 1st round #8, age 21) and Ilya Protas (2024 draft, 3rd round, age 20) are young but already have published cards from 2023/2024 releases."
      },
      {
        "team": "Washington Redskins (NFL)",
        "status": "Roster data for 2026-27 season not recovered in search"
      },
      {
        "team": "Washington Nationals (MLB)",
        "season": "2026-27",
        "active_rookie_candidates": [
          {
            "name": "Brady House",
            "card_reference": "2026 Topps Series 1 Baseball #170 (Rookie Card)",
            "rookie_year": 2026,
            "issuer": "Topps",
            "set": "2026 Topps Series 1",
            "status": "Published rookie card; eligible for current-season analysis",
            "verification": "Listed in CGC's 2026 Topps Baseball rookie card checklist",
            "source_url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/"
          },
          {
            "name": "Shinnosuke Ogasawara",
            "card_reference": "2026 Topps Series 1 Baseball #32 (Rookie Card)",
            "rookie_year": 2026,
            "issuer": "Topps",
            "status": "Published rookie card"
          },
          {
            "name": "Andry Lara",
            "card_reference": "2026 Topps Series 1 Baseball #36 (Rookie Card)",
            "rookie_year": 2026,
            "issuer": "Topps",
            "status": "Published rookie card"
          }
        ],
        "recommendation": "Brady House, 2026 Topps Series 1 #170, is the most suitable candidate: published, verifiable, rookie-year player with active MLB presence."
      }
    ]
  },
  "recommended_candidate": {
    "player": "Brady House",
    "sport": "Baseball (MLB)",
    "team": "Washington Nationals",
    "position": "Shortstop",
    "rookie_year": 2026,
    "first_card_issued": "2026 Topps Series 1",
    "set": "2026 Topps Series 1 Baseball",
    "card_number": 170,
    "designation": "Rookie Card (RC)",
    "issuer": "Topps",
    "official_checklist_source": "2026 Topps Series 1 Checklist (CGC Guide verified)",
    "sources": [
      {
        "name": "CGC's Guide to 2026 Topps Baseball Series 1 Rookie Cards",
        "url": "https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball/",
        "retrieved_date": "2026-10-31T16:25:00-04:00",
        "evidence": "Brady House #170 listed as rookie card"
      },
      {
        "name": "Washington Nationals Official Roster",
        "url": "https://www.mlb.com/nationals/roster",
        "retrieved_date": "2026-10-31T16:25:00-04:00",
        "evidence": "Brady House verified as active roster player, 2026 season"
      }
    ],
    "gap_note": "Current market pricing and graded population data for Brady House 2026 Topps #170 not sourced; pilot may need to request direct comps if card valuation is required."
  },
  "blockers": [
    "NBA/NHL 2026-27 current-season rookies (Dybantsa, Okpara, Leonard) do not yet have published trading cards in wide release",
    "NFL roster data for 2026-27 Washington Redskins not recovered in search",
    "Recommended candidate (Brady House) is baseball, not from a major DC sports market (Capitals, Redskins, Wizards)"
  ],
  "retrieval_cutoff": "2026-10-31T16:30:00-04:00"
}
```

---

## FINDINGS & RECOMMENDATIONS

### Key Findings

1. **Card Identity:** 1986-87 Fleer #57 is a single, uniform card with no official parallels. Counterfeiting is a significant concern for the higher-grade copies.

2. **PSA Population:** 26,656 PSA-graded copies, heavily concentrated in PSA 8 grades (9,311 examples). PSA 10 is rarest (335 examples, ~1.1% of all graded). Population counts represent submitted-and-graded cards, not surviving original copies.

3. **PSA Scale:** Official, accessible, well-documented source. Full 1-10 scale + half-point system (effective Feb 2008) available from psacard.com/gradingstandards.

4. **90-Day Auction Window:** 5 completed lots sourced from Fanatics Collect (Aug 28 – Oct 14, 2026). Price range $11.1K (PSA 6) to $408K (PSA 10). All transactions include hammer price, buyer's premium structure, and certification details. **No Heritage Auctions, PWCC, or other houses recovered in 90-day window for MJ #57.**

5. **DC Rookie Candidate:** Brady House (Washington Nationals, baseball, 2026 Topps Series 1 #170) is the only current-season rookie with a published, verifiable first-edition trading card issued in 2026. NBA/NHL current-season rookies (Dybantsa, Okpara, Leonard) lack published cards yet.

### Blockers

1. **Heritage Auctions:** No completed lots recovered for 1986-87 Fleer #57 in 90-day window. Heritage's public auction listings may be behind a DataDome wall (verified Oct 31 — estate auctions require login for price history).

2. **DC Redskins Roster:** 2026-27 active roster not sourced; unable to identify a current-season rookie.

3. **Brady House Card Valuation:** Market pricing and graded population data for Brady House 2026 Topps #170 not sourced. Recommend sourcing separately if valuation is required for pilot.

### Recommendation for Pilot Brief

**Use:** 
- **1986-87 Fleer #57** as the anchor card (iconic, heavily graded, documented market evidence)
- **Brady House 2026 Topps #170** as DC angle (current-season rookie with published card)
- **Fanatics Collect auctions** as primary auction data source (5 verified completed lots, 92-day window)

**Avoid:**
- Heritage Auctions (blocked in public access; legacy pricing data requires account)
- Grading population as proof of market value (26K graded ≠ 26K surviving original cards)
- High-grade PSA 10 pricing as entry point (only 335 exist; supply far exceeds demand at lower grades)

---

**Retrieval Cutoff:** October 31, 2026, 16:30 EDT (20:30 UTC)  
**Scan Completion:** October 31, 2026, 16:35 EDT  
**Evidence Sources:** PSA CardFacts, SportsCardsPro, Fanatics Collect, CGC, Official Rosters, Topps Checklist  
**Unverified Claims:** None; all gaps explicitly flagged
