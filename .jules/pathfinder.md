# Pathfinder's Journal — Critical Learnings Only

This journal is NOT a log. Entries go here only for critical developer
experience learnings: recurring confusion patterns, workflow issues that
repeatedly slow developers down, rejected DX improvements with important
context, surprising onboarding challenges, or reusable maintainability
patterns for this project. Routine work is not journaled.

Format:

## YYYY-MM-DD - [Title]

**Learning:** [Developer experience insight]

**Action:** [How to apply next time]

---

## 2026-11-16 - Docs that duplicate token values drift from the logo canon

**Learning:** `site/README.md` listed `--bg #f7f3ea` and `--gold #c9a227`
long after PR #29 aligned the live site to the logo canon (`#f9f2e2`,
`#a8895e`). A developer copying the README's hex values would have shipped
off-brand colors. This is the same drift pattern as the onboarding pack's
§3 canon: any doc that restates a brand value instead of pointing at its
source goes stale the next time the source changes.

**Action:** Never duplicate hex values in docs. Point at `src/index.css`
as the single source of truth for design tokens, and treat a README
palette table as a mirror to re-check whenever `index.css` changes.

---

## 2026-11-18 - A hand-listed test command diverges across branches and drops tests at merge time

**Learning:** `npm test` listed each test file by hand. When
`stats.test.ts` landed on main (2026-11-18), seven open branches still
carried older lists, and PR #79's branch had edited the same line to add
`video.test.ts` while dropping `stats.test.ts` — whichever side wins
that merge drops the other's tests while `npm test` still exits green.
A file list every test-adding branch must edit is a merge-conflict
point, not a config.

**Action:** Prefer test-runner discovery (`node --test "src/**/*.test.ts"`)
over hand-maintained file lists. A new `*.test.ts` under `src/` runs with
no script edit, and the line stops being something branches fight over.
If `npm test` ever skips a file, the glob is wrong — never add a file to
the script by hand again.

---

## 2026-11-18 - A checklist in prose is not a check

**Learning:** The README's six-place "Adding a show" checklist (PR #77)
existed before 4 Season Parenting was added — and 4SP still arrived
partial: a dashboard row, no show page, no Vite entry, no Vercel
rewrite, a 404ing feed URL. It took a follow-up PR (#59) to finish
what the checklist had listed. Prose tells the next developer what to
do; it cannot prove they did it, and the failure mode is silence — the
page builds, the site deploys, the show just isn't there.

**Action:** Pin multi-file checklists with a test, not just a README
section. `src/data/show-pages.test.ts` now fails `npm test` when a
show page's wiring is incomplete. When a new checklist lands in the
README, ask in the same PR: what test would fail if a step were
skipped? If the answer is "none", the checklist is a wish.

---

## 2026-11-23 - The SHOWS table is still not importable — pin it by reading App.tsx as text

**Learning:** PR #96 (extract SHOWS to `src/data/shows.ts` plus
`shows.test.ts`) closed unmerged with conflicts, so "Adding a show"
steps 1 and 5 stayed unpinned — and the two drifts it had caught
(Rarely Make History's dashboard YouTube, The Going Rate's Apple URL)
stayed live on main. The show-pages.test.ts header still pointed at
#96 as the future. The pin doesn't need the extraction:
`show-table.test.ts` reads the SHOWS table out of App.tsx as text,
the same pattern show-pages.test.ts already uses for vite.config.ts.

**Action:** When a checklist pin is blocked on an extraction or
refactor that died, pin it by reading the source file as text instead
of waiting for the refactor. And when a PR a comment points at closes
unmerged, update the comment in the same round — a pointer at a dead
PR sends the next developer down a closed road.

---

## 2026-11-28 - A README sentence naming an open PR inverts the day it merges

**Learning:** `site/README.md` said 4 Season Parenting "has a dashboard
row but no show page yet" and "(open PR #59 is adding the missing
pieces)" — true the day it was written, false the day #59 merged
(2026-11-24), and it stayed false on main for four days. A doc that
describes in-flight PR state as the current state is guaranteed to go
stale on success: the merge that fixes the code breaks the doc, and
nobody re-reads the doc after a merge. This is the third README-drift
instance in this journal (brand tokens, 2026-11-16; the checklist,
2026-11-18) — same pattern, new trigger.

**Action:** Never describe an open PR as the current state in a durable
doc. Point at the landed PR as the completed model instead ("PR #59
landed the show page…"), and re-read any README sentence that names a
PR number the week it merges.

---

## 2026-11-29 - A checklist pinned by tests still rots when the tests grow a pin the checklist doesn't name

**Learning:** `src/data/feed-preload.test.ts` landed 2026-11-28 (Inspector, PR #184) and pins a real eighth file for a new show — the feed preload lines in `index.html` and `dashboard/index.html` — but the README's "Adding a show" checklist still said "six places" and named no preload step. A developer following the checklist would add the show, then hit a red suite on a contract the checklist never mentioned. The 2026-11-18 lesson was "pin checklists with a test"; the mirror image is that a new pin must land in the checklist in the same PR, or the checklist under-describes what the suite enforces and the test reads as a surprise instead of a guard.

**Action:** When a test pins a new step in a multi-file workflow, update the README checklist that describes that workflow in the same PR — count the files again, name the test in the pin list. And when re-reading a checklist, check it against the suite's pins, not just the code: the suite is the checklist's other author now.

---

## 2026-12-03 - The "one home" move retired this persona's site/ (Vite) tree

**Learning:** PR #203 (2026-12-01) consolidated the repo: the live app is
now `Website/` (Next.js 16, `next build`, `npm run typecheck` / `lint` /
`test` from `Website/package.json`), the Expo app is `MobileApp/`, and the
old Vite site this task's context still names (`site/`, `tsc -b && vite
build`) is archived under `Archive/old-website-site/`. The task body's
"code under site/", and the journal's `site/README.md` / `src/...` paths,
are all stale — working from them means editing the archived tree, and open
PRs #169 and #206 still reference `site/` and pre-consolidation main. Same
round, second instance of the journal's README-drift pattern:
`Website/README.md` still said "Next.js 15" and claimed Neon Auth was
blocked because "this app is on Next.js 15", false since the move to
Next.js 16.4.6. Also: `npm run lint` (`next lint`) is a dead script —
Next.js 16 removed `next lint` — so fixing lint needs ESLint tooling, an
ask-first item; it was logged, not silently deleted.

**Action:** Before starting, verify the code home from the live tree (root
listing + `Website/package.json`), never from the task context. Treat any
`site/` path in an old PR, journal entry, or the task body as the archived
tree. When a README version number disagrees with `package.json`,
`package.json` wins. When a `lint`/`test` script name looks inherited from
the old stack, check it actually runs on the current framework before
documenting or relying on it.
---

## 2026-12-04 - A restructure that moves code breaks the README's front door the same day

**Learning:** PR #203 ("One home", merged 2026-12-01) moved `site/` to `Archive/old-website-site/` and made `Website/` (Next.js) the live website — but the root README still said the website lives in `site/`, linked `site/README.md`, and gave `cd site` as the first setup command. A new developer following the README hits a missing directory on the first command. This is the fourth README-drift instance in this journal (brand tokens 2026-11-16, checklist 2026-11-18, open-PR sentence 2026-11-28) — same pattern, new trigger: the move, not the edit. The same merge also archived a day of live work: the 2026-12-01 palette pin landed against `site/` and now lives only in `Archive/`, and the ready-but-unopened 2026-11-30 shared-`pagePaths()` change lost its target the same way. The fix was prepared 2026-12-02 but its push was blocked when GitHub write approvals timed out repo-wide that day, and again on 2026-12-04, so the root README sat stale while the fix waited.

**Action:** A PR that moves a directory must update every README that names the old path in the same PR — the root README's setup block first. When re-reading a README after a restructure, run its commands verbatim from a clean checkout; a setup block that can't run is a bug, not a stale sentence. And before opening a PR, check whether its target path is about to move — if a restructure is in flight, the change belongs on the new path or waits.
---

## 2026-12-09 - The Postgres→D1 move retired the README's whole database story

**Learning:** The app moved from Neon Postgres to Cloudflare D1 (SQLite, `DB` binding in `wrangler.jsonc`; `lib/db.ts` header, `.env.example`'s "Do not add a DATABASE_URL", `package.json` with no `@neondatabase/serverless`) — but `Website/README.md` still described Neon in five places at once: the Stack line, the audio-storage line, the auth-storage line, the Setup env list (`DATABASE_URL`), the Deploy paragraph (production `DATABASE_URL`, "Neon SQL editor", `db/schema.sql`), and the project layout (`db/schema.sql`, run via `scripts/migrate.ts` — a script that no longer exists; the legacy Postgres schema file is still on disk). A new developer following Setup would set a `DATABASE_URL` nothing reads, then run `npm run db:migrate` — which targets `--remote` — for a local schema. Fifth README-drift instance in this journal (brand tokens, checklist, open-PR sentence, restructure front door) — same pattern, new trigger: the backend move, not the edit. The drift survived because the truth was already written down in three places (`.env.example`, `lib/db.ts`, `wrangler.jsonc`) and nobody re-read the README against them.

**Action:** When the backend moves, sweep every README section that names it in the same PR — Stack, env list, Setup, Deploy, project layout — not just the section the move touched. `.env.example` is the source of truth for env vars; a README env bullet that `.env.example` contradicts is wrong. Verify setup commands by running them verbatim (`npm run db:migrate:local` applies the four `db/d1` migrations locally; plain `db:migrate` is `--remote`). The legacy `db/schema.sql` (Postgres, `pgcrypto`/`bytea`) and `db/migrations/` are still on disk — a follow-up should either delete them or label them archived, so the next reader doesn't take them for the live schema.

---

## 2026-12-11 - The Vercel→Workers move retired the README's deploy story

**Learning:** Production moved to Cloudflare Workers (`wrangler.jsonc`
owns both custom domains, bindings, and cron triggers; its comment says
the hourly cron "replaces Vercel daily cron"), but `Website/README.md`
still said "deploy to Vercel", gave a "Deploy (Vercel)" section with
Hobby-plan daily-cron limits, and pointed Google sign-in secrets and
local-TTS reachability at Vercel. Worse, `npm run secrets:push` still
sends `SECRETS.env` to the old Vercel project, so following the docs
updates a platform production no longer runs on. Sixth README-drift
instance in this journal — same pattern, new trigger: the platform move.

**Action:** When the deploy platform moves, sweep the README's Stack,
Deploy, secrets, and reachability sections in the same PR, and check
helper scripts (`secrets:push`) for the old platform's name — a script
that silently targets the retired platform is worse than a stale
sentence. `wrangler.jsonc` is the source of truth for where production
runs; a README deploy section that disagrees with it is wrong.

---

## 2026-12-12 - The README Checks list drifted from CI

**Learning:** CI's `check` job runs four commands from `Website/`
(`typecheck`, `test`, `check:sql`, `build`), but the README's "Checks"
section listed only three — `check:sql` (compiles every SQL tagged
template against the D1 schema) was missing. A developer who followed
the README exactly could still go red in CI on a SQL dialect mistake
nothing local had checked. Seventh README-drift instance in this
journal; the trigger this time was a check added to CI without the
README list being updated in the same PR.

**Action:** `.github/workflows/ci.yml` is the source of truth for the
pre-PR checks. When a step is added to or removed from CI's `check`
job, update the README "Checks" list in the same PR, in CI's order.
