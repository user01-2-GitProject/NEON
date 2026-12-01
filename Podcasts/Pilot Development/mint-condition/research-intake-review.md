---
title: Mint Condition — specialist evidence intake review
date: 2026-11-18
type: research
category: Podcasts/Development/mint-condition
tags: development, mint-condition, podcast
---
# Mint Condition — specialist evidence intake review

**Disposition: RECEIVED, NOT CLEARED FOR NUMERIC SCRIPTING.** Concept brief v2 remains the submitted version. This memo is a research QA record, not a replacement pilot brief or permission to produce audio. No source claim is promoted merely because the specialist labels the packet fully verified.

## Custody and basis

Preserved the received packet unmodified as `specialist-evidence-scan-received.md`; calculations are in `research-intake-calculations.json`. The source identifies a retrieval cutoff of October 31, 2026, 16:30 EDT. Primary rechecks made November 1 are recorded individually with UTC timestamps in `research-intake-direct-captures.json`. The extraction backend could not extract pages; direct retrieval was tried instead. PSA CardFacts/standards still returned HTTP 403. No current PSA population has independently cleared.

## Required repairs

1. **Window:** August 1–October 31 inclusive is **92 days**, not 90. The packet itself records 92 in its JSON but repeatedly labels the sample 90-day. Keep the brief's proposed August 3, 00:00 EDT inclusive to November 1, 00:00 EDT exclusive window, or explicitly authorize a different interval. The specialist's 16:30 EDT cutoff also precedes the proposed end of October 31; do not imply complete end-of-day coverage without a later check.

2. **Population denominator:** the grade rows' PSA fields sum to **27,655 including the 998 authentic-only field**, not the declared **26,656**. The numerical-grade PSA fields alone sum to **26,657**. Those differences must be reconciled against saved first-party rows and category definitions—not patched by choosing the convenient total. The reported PSA-8 field is **9,311**; **9,348** is the packet's PSA-plus-CGC field. Its summary mislabels that combined figure as PSA. Keep services and categories separate. Even corrected cross-grader counts must not be called unique surviving cards.

3. **Percentage:** 335 divided by the declared PSA total of 26,656 is approximately **1.26%**, not 1.1%. The alternative declared combined denominator gives approximately **1.25%**. These are arithmetic checks of supplied inputs, not validation of those inputs. Do not replace the percentage until the underlying count, category and snapshot are verified. Do not attach the old percentage to a new denominator.

4. **Sale type and cohort:** the packet contains **three auction records and two fixed-price/accepted-offer records**, not five completed auction lots. It contains **zero PSA-8 auction records** for the pilot's proposed cohort. The mixed PSA-6/9/10 and BGS-9.5 set cannot become one Jordan-price trend. Supply eligible PSA-8 completed-auction evidence or explicitly report that the cohort has no verified sample and request an Editorial re-angle. Do not silently switch grades to use the available prices.

5. **Hammer/premium:** the packet assumes a premium for three rows and repeats the same amount as both implied hammer and premium-inclusive total. Directly checked premier lot `395aa9f8-8c40-11f1-9330-02ffe44e7cf3` displays **$408,000 with buyer's premium**, with a sale date of August 28, 2026.[9] This supports a platform-reported inclusive result—not a $408,000 hammer or an assumed additional fee. Mark hammer and premium amount unknown until the applicable dated terms or actual breakdown is verified. No standard-fee inference is permitted. Accepted-offer rows additionally need proof that the shown amount is the disclosed realized amount, not an old asking price.

6. **Evidence files and source mapping:** the packet includes URLs and retrieval-time assertions, but no raw source-body/screenshot paths for the supplied population and lot fields. Return the actual preserved evidence files and exact supporting excerpts. The CGC URL labeled a Jordan counterfeit alert resolves to a **2026 Topps Series 1 rookie-card guide**.[8] It is useful for the DC candidate but does not establish the alleged Jordan alert. Supply the correct authentication source or remove that claim. Keep historical grading-system notes and numeric qualifiers pending the official rubric capture; do not treat a source title as proof of every transcribed definition.

7. **DC scope and status:** Nationals are expressly eligible under the commission, so baseball is not a DC-scope blocker. The packet's opening “no clear rookie” status, NBA roster assertions and later recommendation conflict; remove irrelevant broad roster/first-ever-card claims rather than treating them as verified. Current-season sporting rookie status is separate from an issuer RC designation. No valuation/population claim for the DC card is ready.

## What the primary recheck does support

- CGC's own 2026 Topps Series 1 rookie guide lists **Brady House #170, Washington Nationals RC**.[8] This is a grading-company guide, **not** a captured issuer checklist. Topps issuer confirmation remains a separate gate.
- The official Nationals active-roster page contains Brady House at retrieval.[10] This supports roster presence then, not a specific sporting rookie-eligibility determination or all of the biographical fields in the packet.
- The premier Fanatics page confirms the displayed premium-inclusive result noted above.[9] That is not settlement verification, a time series, or proof of its catalog population commentary being a current PSA report.

**Recommendation to Editorial:** retain v2 as the concept under review; consider House as a better-documented alternative DC candidate, but do not silently replace the conditional James Wood choice. A House switch requires Editorial selection and issuer identity confirmation. Hold all new population, auction trend and market-price copy until the corrected evidence packet clears. Drop-time research remains a separate parallel task; this packet contains no drop-time recommendation. No audio, new accounts, spend or launch actions.

## Sources

[8] https://www.cgccards.com/news/article/14888/cgc-guide-2026-topps-baseball
[9] https://www.fanaticscollect.com/premier/395aa9f8-8c40-11f1-9330-02ffe44e7cf3
[10] https://www.mlb.com/nationals/roster
