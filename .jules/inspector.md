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

## 2026-11-17 - Hand-maintained data tables drift silently; test them against each other

**Learning:** The show table (SHOWS) and the dashboard snapshot (SHOW_STATS)
are edited by hand in two files and must agree on slug, name, and every
listening/feed URL — but nothing checked that, and they had already drifted
in two places: Rarely Make History's YouTube link (dashboard pointed at the
generic channel page, the show page at its playlist) and The Going Rate's
Apple URL (cosmetic slug difference, same podcast ID). A cross-table test
fails loudly on exactly this drift, and paired-null invariants
(applePlays/appleHours, tuneinSessions/tuneinHours, latestTitle/latestDate)
guard the dashboard's "not yet reported" rendering — a half-filled pair
would print a dangling number.

**Action:** When two hand-edited tables describe the same entities, add a
test asserting they agree field-for-field, and assert paired nullable fields
are set together or both null. Keep the test next to the data
(`src/data/*.test.ts`) and run it from `npm test`. SHOWS now lives in
`src/data/shows.ts` so the test can import it without pulling in App.tsx.
