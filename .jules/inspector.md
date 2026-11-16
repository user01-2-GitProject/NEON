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
