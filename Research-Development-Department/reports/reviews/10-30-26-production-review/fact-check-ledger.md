---
title: Source and fact-check ledger
date: 2026-10-30
type: report
category: Research-Development-Department/reports/reviews/10-30-26-production-review
tags: neon, reports, report
---
# Source and fact-check ledger

Status: internal historical candidate. Source retrieval is not approval. All numbers in speech are written out. Bracketed IDs refer to `citation-ledger.json` and the generated Sources block in `complete-script.md`. No external facts are inferred from the old benches without rechecking primary documents.

## Clock and data discipline

- **Preparation:** October 30, 2026, America/New_York, EDT (UTC−04:00). Initial source retrieval ended at **2026-10-30 16:56:50 EDT / 20:56:50 UTC**; exact per-request timestamps appear in `retrieval-manifest.json`. Document build time is separate in `qa-report.json`.
- **Publication/episode date:** UNRESOLVED. The preparation date is not an episode date and this is not an October 30 close report.
- **Market session:** historical January 27 and January 28, 2021 U.S. equity-session dates in America/New_York, EST (UTC−05:00). No live session selected or current quote retrieved. No after-hours data used. The report supplies a close and an intraday high, not an exact trade timestamp, quote venue, or fresh adjusted series. Do not call the high a closing price.
- **Historical data cutoff:** January 28, 2021 for the two price observations. The staff's interpretation is a later report **dated October 14, 2021**, not information assumed available during January. The retrieved copy is a Wayback snapshot **October 22, 2026 at 19:03:08 UTC**, retrieved October 30. It is not represented as the live SEC response.
- **Other event dates:** LTCM loss period through August 31, 1998, described in testimony October 1, 1998; Gill/Huffman statements for hearing February 18, 2021. No contemporary holding, executive status, sentiment, or forecast inferred.
- **Education sources:** current retrieved Investor.gov versions. Short-sales bulletin original October 29, 2015, marked updated September 9, 2026; options bulletin original March 18, 2015, marked updated July 16, 2026; margin bulletin June 10, 2021. These are not claimed to be the January 2021 editions.

## Claim ledger

| Claim / script module | Type | Evidence and locator | Verification and limitation |
|---|---|---|---|
| Short sale generally sells stock not owned/borrowed; price-rise loss is potentially uncapped / B2 | Financial mechanism | [1], `evidence-01.txt`, “What is a short sale?” and risk paragraph | Direct SEC investor-education text; not a comprehensive legal/compliance account. No settlement-cycle or naked-short claim used. |
| Ten shares at $50 → $500 proceeds; repurchase at $40 → $400 cost/$100 gross difference; at $70 → $700/$200 gross loss / B2 | Original hypothetical arithmetic | `build_review.py` arithmetic assertions | All branches executed; no real security/trader; excludes borrowing/other costs. Not a return calculation or a practical short-sale workflow. |
| Options' contractual right, call/put distinction, premium loss / B3 | Financial mechanism | [2], `evidence-02.txt`, “What are Options?”, call/put definitions, “Risks” | Source supports basics; no recommendation, expiry-day rule, contract multiplier, or trading strategy prescribed. |
| $347.51 reported close January 27, 2021 / M1 | Historical reported market observation | [15], archived SEC staff report, printed p.18 (PDF page 19), paragraph beginning “Price increases”; `evidence-15.txt` search `347.51` | As printed in report; NOT current/split-adjusted. No cross-type return calculated. |
| $483.00 intraday high January 28, 2021 / M1 | Historical reported market observation | [15], same paragraph, “following day” | Date derived from January 27 followed by next day; not a January 28 close and not a tradable price promise. Exact trade time/venue unavailable. |
| Staff did not find evidence of a GME January 2021 gamma squeeze / M2 | Attributed historical staff finding | [15], printed p.29, first paragraph; `evidence-15.txt` search `gamma squeeze` | Narrow scope preserved; not “gamma squeezes impossible,” not evidence about 2026, not a Commission finding. |
| Report is staff work, not rule/Commission statement / M2 | Source-authority qualification | [15], cover disclaimer | Read directly; does not invalidate or elevate other causal narratives. |
| Broker may liquidate margin securities without consultation; losses can exceed initial investment / M3 | Financial mechanism/risk | [3], `evidence-03.txt`, “Recognize the Risks” | General SEC education; no individual broker's agreement or personalized account advice. |
| LTCM strategy involved price discrepancies, leverage and expected convergence / C1 | Historical account | [5], McDonough October 1, 1998 statement, “Background” | Replaces weak Wikipedia bench provenance with primary testimony; do not reuse bench's “long-volatility” characterization. |
| 52% loss for year through August 31, 1998 / C1 | Historical attributed metric | [5], paragraph beginning “The unusual widening of credit spreads” | McDonough reports partners' investor letter; not AUM, liquidation value or recapitalization amount. |
| No Federal Reserve funds put at risk in private-sector refinancing / C1 | Historical attributed statement | [11], Greenspan October 1, 1998, opening | Attributed, not generalized to all consequences/costs; no bailout amount given. Both Fed sources participate in same institutional account, not independent corroboration. |
| Gill hearing February 18, 2021 / C2 | Historical event date | [8], House committee event record; [7] associated prepared testimony | Date confirmed by committee record. Prepared testimony is not a verbatim transcript of oral delivery. Hearing time not used in speech; source page lists noon but does not explicitly state time zone. |
| Gill said company undervalued; many options expired worthless / C2 | Attributed historical statement | [7], prepared testimony pp.1–4, especially p.4 paragraph starting “I want to pause” | Self-report, not audited returns or independent confirmation. No present holdings, current endorsement or private-life claims. |
| Huffman described WSB humor/memes/reactions to gain/loss / C3 | Attributed historical culture account | [14], submitted testimony February 18, 2021, p.2, “WallStreetBets is a real community” | House link misleadingly contains `Bio` in filename, but document itself is testimony. Platform executive perspective; NOT direct current WSB specimens or representative sentiment. |
| Three-thirds, Watch, history, 15–30 minutes, call-sign spelling, robotic identity and no-advice lines | Production canon | Library `NEON/Markets Show/FRAMEWORK.md`, sections Structure/Length/Hard lines; remote decisions snapshot | Constitutional rules read directly. Current bible and later approvals missing. Balanced historical thirds do not constitute satisfaction of current daily format. |
| DDD / Sonny and Coach house promo | Internal brand fact | Project README; Library NEON README and remote README | No schedule or live-feed claim in promo. Reverse promo provided as separate proposed copy; not inserted in another show's episode. |

## Interpretation and creative material

Business-thesis-versus-trade questions, close-versus-high comparisons, caution about causal layers, hypothetical readers/editorial meetings, robot dialogue, and evaluative lines are explicitly analysis, opinion, hypothetical or original creative framing. They do not assert new findings about named traders. The script avoids current predictions, targets, buy/sell/hold instructions, claimed sponsors, invented listener comments, and fabricated direct quotes. Royalty language is the show's fiction, not literal authority.

## Rejected / not imported

- The existing Library's October 23, 2026 $24.82/volume/weekly-return claims: not independently reverified, therefore excluded entirely.
- The historical bench's approximate 140% short-interest/squeeze-causation account and problematic LTCM/Archegos descriptions: not imported.
- Sources [4], [6], [9], [10], [12], [13] remain registered to document unsuccessful/unused retrievals; not cited as evidence. Direct SEC requests and GameStop IR were 403; Reddit ultimately blocked. The SEC archival recovery is [15].
- No live Reddit report, no invented post title/user/date/upvotes, no current Cohen role or Gill holdings. A historical public-testimony treatment cannot replace an actual contemporary culture read without approval.

## Verification limits and correction rule

The citation-evidence validator proves cited identities exist and have matching text evidence; it does not prove every inference. Its whole-script coverage percentage includes dialogue/jokes/analysis and is not a fact-check completeness score. This table is the load-bearing factual checklist. Automated checks are in `qa-report.json`; no audio or human listening pass has occurred. A separate read-only editorial review has been requested, not presumed passed.

If a date/value/attribution changes: stop release, amend the specific ledger row, source attachment and spoken line together; rebuild, rerun citation/arithmetic/clock checks, and return the changed script for review. Never correct by silently relabeling an old price as current.
