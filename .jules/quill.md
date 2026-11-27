# Quill ✒️ — Journal

Critical communication learnings only. Not a log.

## 2026-11-16 - A fallback link must lead somewhere new

**Learning:** The episode-list failure message linked to "the show's listen page" — but the show page *is* the listen page, so the offered next step just reloaded the page the reader was already on. A next step that goes nowhere is worse than no next step: it reads as a working escape hatch and wastes the reader's one click.

**Action:** When writing any error or empty state, check where the fallback link actually lands. If the destination is the current page, point the reader off-page instead (here: Apple Podcasts, where every show already has a link) and say what they can still do there.

## 2026-11-18 - A show's status is stated in four places, not three

**Learning:** The 2026-11-16 entry recorded a show's status as stated three times (schedule chip, details paragraph, About show list) — but the About page states The Going Rate's launch a fourth time, in the channel paragraph ("The Going Rate joins them at its launch"), and the list-only fix left that sentence stale. A fix that clears one stale sentence while certifying the page fixed is worse than the stale sentence alone: it tells the next reader the page was checked.

**Action:** When a show's status changes, grep the whole About component — the show list and the paragraphs around it — not just the list entry. The count in the 2026-11-16 entry is now four.
## 2026-11-20 - Two labels, one destination: the second label lies

**Learning:** Every home show card carried two text links — "About the show →" and "Listen →" — that both landed on the same show page. The card already says what the show is, and the subscribe row already links out to the real listening platforms, so "Listen →" promised an action the destination did not deliver: the show page opens on about copy, with the players further down. A visitor who clicks "Listen" expecting a player has to guess why they landed on an about page — the same failure as the 2026-11-16 fallback link, one step earlier in the journey.

**Action:** If two links share a destination, keep one label — the one that honestly names the destination. Never add a second label that promises a different outcome for the same URL; the extra choice costs the visitor a decision, and the click costs them trust.

## 2026-11-26 - The card line is the summary; the first paragraph is the expansion

**Learning:** 4 Season Parenting's home-card description and its show page's first details paragraph said the same thing in the same words — "every trip is planned twice" twice in a row, plus a trailing "A NEON show, on the Needlessly Engineered Online Network" that the page already says in its "Part of N E O N" section. Every other show's description is one line; 4SP's was a paragraph, so its home card dwarfed the rest and its show page repeated itself. The same text also lived a third time, verbatim, as the show page's JSON-LD description — the convention is that the two agree, so a fix to one without the other is a drift, not a fix.

**Action:** When writing or reviewing a show's description, read it against details[0]: the description states the premise in one or two sentences; whatever it leaves out is what details[0] must add. If details[0] adds nothing, the description is too long, not the details too short. And when a description changes, change the show page's JSON-LD description to match — grep the show's index.html, don't assume it follows.

## 2026-11-27 - The About page hardcodes the lineup; Home and Dashboard don't

**Learning:** The About page states the network's show count three times — the intro ("Five AI-produced podcasts"), the show list, and the meta description in site/about/index.html — all hand-written, while the home page and the dashboard render the same lineup from the SHOWS and SHOW_STATS tables. When 4 Season Parenting launched, the tables picked it up everywhere except About, so the page said "Five" and listed five shows for a six-show network, and the meta description repeated the wrong count to search engines. A hardcoded count plus a hardcoded list is a lineup change waiting to go stale.

**Action:** When a show launches, joins, or leaves, update the About intro count, the About list, AND the About meta description — grep site/about/index.html too, not just App.tsx. If the count ever disagrees with SHOWS.length, the About copy is the stale one.
