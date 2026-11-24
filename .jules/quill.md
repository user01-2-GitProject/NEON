# Quill ✒️ — Journal

Critical communication learnings only. Not a log.

## 2026-11-16 - A fallback link must lead somewhere new

**Learning:** The episode-list failure message linked to "the show's listen page" — but the show page *is* the listen page, so the offered next step just reloaded the page the reader was already on. A next step that goes nowhere is worse than no next step: it reads as a working escape hatch and wastes the reader's one click.

**Action:** When writing any error or empty state, check where the fallback link actually lands. If the destination is the current page, point the reader off-page instead (here: Apple Podcasts, where every show already has a link) and say what they can still do there.

## 2026-11-18 - A show's status is stated in four places, not three

**Learning:** The 2026-11-16 entry recorded a show's status as stated three times (schedule chip, details paragraph, About show list) — but the About page states The Going Rate's launch a fourth time, in the channel paragraph ("The Going Rate joins them at its launch"), and the list-only fix left that sentence stale. A fix that clears one stale sentence while certifying the page fixed is worse than the stale sentence alone: it tells the next reader the page was checked.

**Action:** When a show's status changes, grep the whole About component — the show list and the paragraphs around it — not just the list entry. The count in the 2026-11-16 entry is now four.
