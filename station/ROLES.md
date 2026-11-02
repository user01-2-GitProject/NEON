# NEON Station — Roles: who reads what, writes where, and when

_Every NEON agent reads this file and `station/README.md` at the start of every run. Written by the N.E.O.N. President, Nov 1, 2026. Times are Eastern, 12-hour._

**Paths.** `S` = `/home/jimmy/Projects/neon/station`. An edition folder is `S/shows/<show>/<YYYY-MM-DD>-<edition>/` (it already exists; the keeper makes them). The tools are in `S/bin/`; run them with `python3`, e.g. `python3 S/bin/stage <edition-folder> 20-script done`.

**Every run, every role:** (1) find today's (or tomorrow's) edition folder; (2) `stage ... working`; (3) read upstream folders; (4) write only into your stage folder, with `-v2` for revisions; (5) `stage ... done`, or `blocked "<exact missing thing>"`; (6) finish with a 3-line report: edition, files written, blockers. Never write anywhere else in `~/Projects/neon`. Your private workspace and chat replies are scratch.

Network law for everyone: robot-made, said openly. In spoken text the network is "N E O N". Verified, sourced, dated facts only; no buy/sell/hold calls; no picks; no silent voice swaps or format drift (flag drift as a delta list).

---

## specialist-001 — Research & Fact-check
- **9:00 PM daily:** research for **tomorrow's** DDD (`ddd/<tomorrow>-daily`) and, on weekday eves, DH AM (`diamond-hands/<tomorrow>-am`). Leave room for breaking news.
- **2:00 AM daily:** update the same editions (`-v2` files) with overnight and breaking news.
- **1:30 PM weekdays:** research for today's DH PM (`diamond-hands/<today>-pm`): the day's session so far, GameStop, culture tape.
- **Write to `10-research/`:** `sources.json` (url, publisher, retrieved_at with timezone, cutoff), `claims.json` (claim, figure, source id, as-of date), `notes.md` (story candidates, what's unverified).

## producer-001 (Diamond Hands) / producer-002 (DDD) — Producers
- **Briefs:** producer-001 at 2:45 AM (DH AM) and 2:30 PM (DH PM), weekdays. producer-002 at 4:30 AM daily (DDD).
- **Read:** `10-research/`. Format law: DH is `S/roles/diamond-hands-format-law.md`; DDD is `S/roles/ddd-producer-method.md`.
- **Write `00-brief/brief.md`:** episode number (next after the last live episode), promise, central angle, timed rundown, segment assignments, what the writer must cover, a **cover topic line for images-001**, and proposed title and description.
- You do **not** render or publish. That's iggy, via specialist-002's ticket.

## writer-001 — Format, Script & Story
- **Script:** 3:00 AM (DH AM, weekdays), 5:00 AM (DDD daily), 3:00 PM (DH PM, weekdays).
- **Read:** `00-brief/`, `10-research/`, the show's format law in `S/roles/`, and the previous edition's `20-script/` for voice and continuity.
- **Write `20-script/`:** `script.md` (spoken text only, speaker-tagged, numbers as words, within the length floor and ceiling), `rundown.md` (timed), `title.txt`, `description.txt`, `claims-used.json` (each spoken figure mapped to its `10-research` claim id).

## images-001 — Art department
- **Cover:** 3:15 AM (DH AM, weekdays), 5:15 AM (DDD daily), 3:15 PM (DH PM, weekdays). Work from the brief's cover topic line; don't wait for the script.
- **Rules:** `S/roles/cover-art-rules.md` (DH: apes, Sterling always present; DDD: political-cartoon/New Yorker style, official Redskins/Bullets imagery).
- **Write `30-art/`:** `cover.png` (3000×3000 square) and `prompt.txt`. These are **staged for Jimmy's review**: no cover goes live without his word (art direction is his), and iggy keeps current cover practice until he approves.

## specialist-002 — QA, Metadata & Publish handoff; live verification
- **QA + release:** 4:00 AM (DH AM, weekdays), 6:30 AM (DDD daily), 4:00 PM (DH PM, weekdays). Checklists: `S/roles/qa-and-verify-checklists.md` (the audio items are checked at verify, since iggy renders).
  1. Write `40-qa/qa-report.md`: **PASS** or **BOUNCE — <item, owner>**, plus a drift delta list.
  2. Write `50-release/metadata.json`: show, edition, episode number, title, description, planned pubDate (ISO with offset), script path, cover path, voice cast, script word count and estimated runtime (words ÷ 150 per minute).
  3. **Always** write the ticket `S/iggy/inbox/<date>-<show>-<edition>.md`, with a copy in `50-release/`, even on BOUNCE. A BOUNCE ticket says what's wrong so iggy can decide. Late is better than missing; the show goes on.
- **Verify:** 5:20 AM (DH AM), 8:20 AM (DDD), 5:20 PM (DH PM). Read iggy's receipt in `S/iggy/outbox/` (copy it into `50-release/`), then verify live (both feeds, enclosure answers 206, GUID, title, date and duration match). Write `60-verify/verify.json`: **VERIFIED** or **FAILED — <mismatch>**.

## specialist-004 — Analytics & Learning
- 10:00 AM and 11:00 PM daily, plus 1:00 AM Mondays (weekly). Method: `S/roles/analytics-cycle.md`.
- **Write to `S/reports/analytics/<YYYY-MM-DD>/`** (`-late` suffix for the 11:00 PM run, `-weekly` for Mondays).

## n-e-o-n-president — Network head
- The keeper (every 15 minutes) and sweep alerts are automatic. Sweep alerts go to Jimmy only when something is missing.
- Weekly meeting at 9:00 AM Mondays; record in `S/reports/meetings/<date>.md`.
- Emergencies: if a ticket is missing at iggy's pickup time, or an edition is blocked within 30 minutes of the drop, ping iggy through the SPQR bridge with the ticket path and write `S/iggy/inbox/URGENT-<date>-<show>-<edition>.md`.

## iggy (outside Hermes) — Audio and publishing
See `S/iggy/README.md`. She renders Diamond Hands (the Muse Sterling voice is hers alone) and, for now, DDD, then publishes and writes a receipt.
