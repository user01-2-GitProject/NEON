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

## 2026-11-19 - Telemetry verified ad hoc, never committed

**Learning:** Compass verified recordEvent with a one-off Node harness that never landed in the repo — the funnel's only writer had zero committed tests, so the next edit to the 50-event cap, the page-path-only rule, or the storage-failure swallow would have shipped with no net. Verification that lives outside the suite evaporates the moment the run ends.

**Action:** When a verification harness proves a module's contract, commit it as a suite test in the same PR — an ad-hoc check is not coverage.

## 2026-11-24 - A consistency test that cannot parse null hides the drift it exists to catch

**Learning:** The show-table test parsed App.tsx as text and assumed every link field is a URL string or the one known identifier — so when PR #59 landed 4 Season Parenting with legitimately null listings (Apple submission in progress), the parser threw instead of reporting the drift, and the suite went red on main with the real disagreement (stale nulls, a feed URL that 404'd when filed, a live Apple listing the page hid) invisible behind the parse error. The same fix exposed the second half: Show was the literal union (typeof SHOWS)[number], which narrowed EpisodeList's show to never in the RSS fallback once every show had an Apple link, so a data correction broke the build. Both failures share a cause: code that assumes a shape the data has already outgrown.

**Action:** When a test parses source as text, model every legitimate value shape (null included) and fail loudly on unknown shapes, never throw on a known one — a null must parse as null so agreement (including null-vs-null) is still enforced. And never derive a component's prop type as a literal union over data that gains values over time; use an explicit type with nullable fields, the shape the dashboard's ShowStats already uses.

## 2026-11-27 - A wiring test that enumerates from one side cannot catch the other side missing

**Learning:** show-pages.test.ts derives its slugs from the directories under site/shows, so it pins every page's wiring — but a SHOWS entry with no page directory passed the suite while the home card linked to a path that falls back to the home page. The file even documented the gap as unpinned. One-sided enumeration is the blind spot: whichever side supplies the key set is the side that can never be caught missing.

**Action:** When a test pins an agreement between two hand-maintained lists, enumerate from both sides — assert every key on side A has its counterpart on side B, and every key on side B has its counterpart on side A. The show-table test now does this for SHOWS vs the show-page directories, in both directions.

## 2026-11-28 - One page, two feed URLs: the JSON-LD webFeed is not the fetched feed

**Learning:** Every show page carries two feed URLs for the same show — the same-origin `<link rel="preload" as="fetch">` href (what the browser actually fetches) and the pawating-host JSON-LD `webFeed` (metadata only). A test that extracts feed URLs with a bare `feed.xml` grep from a show page pins the wrong host and would bless a preload pointing at the feed host, which the CSP `connect-src 'self'` blocks. The same run found the third copy of the agreement unpinned: the preload lists in `index.html`, `dashboard/index.html`, and each show page all carry "must match" comments pointing at App.tsx SHOWS / stats.ts, and none of it was enforced — a new show's missing preload fails silently, as a slow page rather than a red suite.

**Action:** When extracting a URL from a page, scope the extraction to the element that performs the fetch (the `<link>` tag, the `feed:` field) — never grep the whole file for a path suffix. And treat a "must match" comment in static HTML as an unenforced contract: it is a test waiting to be written, not documentation of a guarantee.

## 2026-11-29 - JSX tag regexes must swallow `=>` in props

**Learning:** A source-parse test that extracts `<button>` tags with a
bare `<button[^>]*>` truncates the tag at the `>` in an
`onClick={() => ...}` arrow — the tag ends before `aria-pressed`, so
the test reads a correct toggle as missing its pressed state (or misses
the toggle entirely). The fix is to let the tag pattern consume `=>` as
a unit (`<button(?:=>|[^>])*?>`) with the arrow alternative first:
`[^>]` eats the `=` before `=>` can match if it comes second.

**Action:** When a test parses JSX tags as text, use the
`=>`-swallowing tag pattern, and verify the extraction against the real
files with a quick node one-liner before trusting the test — a regex
that truncates tags only fails loudly here because the count assertion
catches the toggle it can no longer see.

## 2026-12-05 - Website tests are not self-contained: a Website-only checkout fails 20 tests

**Learning:** `Website/tests/*.test.cjs` reads across the repo root — `../MobileApp/...` (sync-contract, mobile-home, mobile-live, mobile-api, mobile-brand, brand-assets, sentry, store-assets, push-token) and `../.github/workflows/backup.yml` (backup). A Website-only mirror fails 20 tests that look exactly like real regressions from the latest merges (the first run blamed the newspaper-home merge); every one was a missing file outside Website/, plus `MobileApp/node_modules` for expo-constants. The suite only goes green with the whole repo root synced: Website + MobileApp + .github, with both node_modules trees.

**Action:** Never run `npm test` from a Website-only checkout. Sync the repo root, not just Website/, and symlink both node_modules trees into the workdir before trusting a red suite — confirm each failure's missing path is a mirror gap before treating it as a regression.

## 2026-12-08 - Un-awaited fireEvent poisons the NEXT MobileApp test

**Learning:** In MobileApp's Jest + @testing-library/react-native suite, two `fireEvent(...)` calls in a row without `await` leave React 19's act queue unsettled (console shows "You seem to have overlapping act() calls"). The test containing them still passes — but the NEXT test's `render()` produces a tree `screen` cannot see, so it fails in ~2ms with a misleading "Unable to find an element with accessibility label: ..." even though the element renders fine alone. Bisected Dec 8 on the Now Playing tests: one un-awaited accessibility-action fire was fine, two broke the following test; awaiting every fireEvent fixed it, as did dropping the second call. The existing suite always writes `await fireEvent.press(...)` — that await is load-bearing, not style.

**Action:** Always `await` every `fireEvent` in MobileApp tests, including `fireEvent(el, "accessibilityAction", ...)` — never fire twice in a row un-awaited. If a test fails with "element not found" in ~0ms right after a passing test, suspect the PREVIOUS test's un-awaited events before suspecting the render.
## 2026-12-09 - A mocked dependency plus a single-shape unit test leaves the real input shape untested

**Learning:** The Dec 9 mp3 join crash (D1 BLOBs arrive as plain ArrayBuffers; `stripMp3Metadata` called `.subarray` on one) shipped with tests on both sides of it and neither could catch it: `generate-episode-audio.test.cjs` mocks `@/lib/mp3` wholesale, so the real join never runs in the integration test, and `script-quality.test.cjs` exercised the real `joinMp3`/`stripMp3Metadata` with Uint8Array pieces only — the one shape D1 never sends. A mocked seam and a unit test that feeds a single input shape are two halves of the same blind spot: each side assumes the other covers the production shape.

**Action:** When a test mocks a pure module, check what the module's own unit test actually feeds it — and when a unit test covers a function that consumes driver-shaped data (D1 BLOBs, sqlite Buffers), feed every shape the drivers produce, not just the convenient one.
