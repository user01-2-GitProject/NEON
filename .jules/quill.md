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

## 2026-11-29 - The share cards carry the lineup sentence too

**Learning:** The home page's lineup sentence — "covering markets, Washington sports, true crime, women's history, and everyday prices" — is written three times in `site/index.html` alone: the `og:description`, the `twitter:description`, and the JSON-LD Organization description, each a separate string. Fixing only the JSON-LD description leaves the two social descriptions naming a five-show network, so a shared link still describes the old lineup even after the page itself is fixed. A share card is a first impression: the sentence a visitor sees in a chat or on social media is the network's pitch, not a footnote.

**Action:** When a show launches, joins, or leaves, grep for the lineup sentence, not the file — the same words in `site/index.html` appear three times (og, twitter, JSON-LD), and the full count across the site is seven places: the About intro count, list, and meta description; the home JSON-LD block; the dashboard meta description; and the home page's `og:description` and `twitter:description`. Keep all three copies of the sentence in `site/index.html` word-identical, so no single fix can leave the others behind.

## 2026-12-01 - A collective platform claim is falsified by the next launch

**Learning:** The About page said "each is also on Spotify and YouTube" — true while every launched show had both listings, false the moment Never Hurt a Fly launched with neither and 4 Season Parenting without Spotify. The show table states listings per show; a collective sentence states them for all shows at once, so one launch without a listing breaks it silently. The per-show listening links already say where each show lives, so the collective claim added nothing but the error.

**Action:** Never write "each show is on X" on a network page. Point at the per-show listening links instead; if a platform claim names a platform, name the shows it actually covers.

## 2026-12-05 - A raw error is the operator's only diagnostic — collapse it, don't delete it

**Learning:** The home, Browse, and Library pages all printed the raw database error to the visitor — the home page even told them to set `DATABASE_URL` and run `npm run db:migrate`. The instinct is to delete the technical text outright, but the rendered error is the operator's only diagnostic for a down database: nothing logs it server-side. Deleting it would fix the visitor's view and blind the operator at the same time.

**Action:** When a user-facing error carries the only diagnostic, lead with plain language ("Shows aren't loading right now — please try again in a bit") and keep the raw error one click away under a collapsed "Technical details" disclosure. Same shape applies to any future error surface in the app (generation runs, show-page failures): friendly line first, diagnostics collapsed, never deleted, never on first paint.

## 2026-12-06 - A settings row that names controls that don't exist invents a capability

**Learning:** Settings showed a "Listening" row — "Playback · Streaming quality · Crossfade", value "Auto →" — but the app has no playback-quality or crossfade setting anywhere, and the chevron led nowhere. The setting names themselves promised controls the app never implemented, so removing only the chevron would have left the invented capability in place. Same family as the 2026-11-20 label lie, one step further: not a label pointing at the wrong destination, a row with no destination at all.

**Action:** When a Settings row names a control, check a real control exists behind it. If there is none, delete the row — don't just de-link it. The names are the promise.

## 2026-12-07 - A scope picker must name the permission, not the enum

**Learning:** The Devices and Token Admin panels offered token scopes as raw enum values — `read_only` / `read_write` — under a bare "Scope" label, and the token tables printed the same raw values. A user granting a token had to guess what each choice permits, and the guess followed them into the list. Same family as the 2026-12-06 settings-row learning: the names are the promise, and a permission name only a developer can read is a promise the user can't evaluate.

**Action:** Label a scope by what it allows ("Read only — view only", "Read and write — view and make changes") in the picker, and the short label ("Read only" / "Read and write") wherever the stored scope is shown. Keep the stored values unchanged — only the display text changes. One shared `scopeLabel` helper, so the picker and the tables can't drift.

## 2026-12-09 - A hardcoded lineup list does not track launches

**Learning:** 4 Season Parenting has aired since November, with a home card and a show page, yet the About page's "The shows" list named five shows and its meta description named five topics — no parenting, no family field trips. The home cards are DB-driven and update themselves when a show launches; the About list is hardcoded, so it silently kept describing the old lineup. A visitor reading About learned the network has five shows when it has six airing. Same family as the 2026-11-29 lineup-sentence learning, one step further: not a stale sentence in a list of copies, a whole show missing from the canonical list.

**Action:** When a show launches, joins, or leaves, check the About list and its meta description against the live show roster — not just the lineup sentence's other copies. The DB is the source of truth; any hardcoded list is a copy that drifts.
