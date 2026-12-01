# Gardener's journal — critical maintainability learnings only

Not a log. Entries here record only recurring maintenance problems,
cleanups that unexpectedly caused issues, rejected cleanups with valuable
context, code organization patterns unique to this project, or surprising
sources of technical debt. Routine cleanups do not get entries.

Format: `## YYYY-MM-DD - [Title] **Learning:** ... **Action:** ...`

## 2026-11-28 - SHOWS URLs must stay literal strings
**Learning:** `site/src/data/show-table.test.ts` reads `site/src/App.tsx` as text and parses the SHOWS table: each show's `feed`, `apple`, `spotify`, and `youtube` must be a string literal, `null`, or the bare identifier `YOUTUBE_PODCASTS_URL` — anything else (e.g. a template literal built from a shared `SITE_ORIGIN` constant) fails the suite loudly. Consolidating the repeated `https://www.needlesslyengineeredonlinenetwork.com` origin into one constant is a rejected cleanup, not a missed one.
**Action:** Leave SHOWS URLs as literals; if the origin ever changes, update the literals (and the dashboard table in `src/data/stats.ts`, which the same test cross-checks).
