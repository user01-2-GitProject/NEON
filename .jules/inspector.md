# Inspector's journal — critical testing learnings only

## 2026-11-16 - First test setup: Node's built-in runner, no new framework

**Learning:** The repo had no test runner and no test script, and introducing a
framework (Vitest, Testing Library) is an ask-first change — but Node 24's
built-in `node:test` runner plus native TypeScript type-stripping covers pure
modules with zero new dependencies. The one gotcha: `tsconfig.app.json` sets
`"types": ["vite/client"]`, so a test file under `src/` cannot resolve
`node:test` / `node:assert` types until it carries a
`/// <reference types="node" />` line; without it `tsc -b` fails with
TS2591 even though `@types/node` is installed. Pure helpers must also be
extracted out of `App.tsx` first — nothing in the app is exported or
importable as-is — and anything touching `DOMParser`/`fetch` stays
untestable in plain Node, so `stripHtml` and `fetchEpisodes` stay in the
component for now.

**Action:** Keep new tests in `src/lib/*.test.ts` next to the pure module
they cover, run them with `npm test` (`node --test <file>`), and put the
`/// <reference types="node" />` line at the top of every test file.
Extract helpers into `src/lib/` before testing them; never add a test
framework without asking first.

## 2026-11-18 - Duplicated show facts: SHOWS vs SHOW_STATS, and the 4SP asymmetry

**Learning:** The show table and the dashboard snapshot duplicate the
same facts by hand (slug, name, feed, Apple, Spotify, YouTube), and the
new cross-consistency test caught two live drifts on its first run:
Rarely Make History's dashboard YouTube link pointed at the generic
channel page while the show page linked its real playlist, and The
Going Rate's Apple URL differed in form between the tables. The trap
for the next test: 4 Season Parenting is dashboard-only (item 64) — it
has stats but no show page — so the tables must never be asserted
equal; pin the subset (every show page has stats) plus field agreement
on the overlap.

**Action:** When a new show lands, update both tables and let
shows.test.ts catch the drift. Never assert slug-set equality between
SHOWS and SHOW_STATS.
