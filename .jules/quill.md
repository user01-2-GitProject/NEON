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

## 2026-11-28 - The hardcoded lineup lives in five places, not three

**Learning:** Yesterday's About fix covered the About intro count, the About list, and the About meta description — but the same 4 Season Parenting launch left two more hardcoded lineups stale: the home page's JSON-LD (the Organization description listed five topics, and the PodcastSeries list had five entries) and the dashboard's meta description (five shows named, while the dashboard itself renders six cards). Search copy is user-facing copy: a dashboard snippet promising five shows for a six-show page, and structured data telling search engines the network has five shows, are the same staleness as the About page saying "Five" — just one click further from the visitor.

**Action:** When a show launches, joins, or leaves, update every hardcoded lineup, not just About: the About intro count, list, and meta description; the home page's JSON-LD Organization description and PodcastSeries list (site/index.html); and the dashboard meta description (site/dashboard/index.html). Grep site/ for the other shows' names — any file that names the lineup by hand is a spot the SHOWS and SHOW_STATS tables cannot fix.
