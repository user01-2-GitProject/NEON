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
