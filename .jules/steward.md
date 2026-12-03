# Steward's journal — critical maintainability learnings only

Not a log. Entries here record only recurring code smells, refactoring
patterns that consistently help, rejected cleanups with architectural
lessons, surprising sources of technical debt, or reusable organization
patterns. Routine cleanups do not get entries.

Format: `## YYYY-MM-DD - [Title] **Learning:** ... **Action:** ...`

## 2026-11-16 - EpisodeCard extraction deferred for the in-flight player
**Learning:** The episode-row markup in `EpisodeList` and `ArchivePage`
(`site/src/App.tsx`) is duplicated — same article/img/body/meta/desc/audio
structure — but the in-flight in-site audio player work (item 36, branch
`neon/audio-player`) rewrites both rows, replacing the `<audio controls>`
elements with shared-player rows. Extracting a shared `EpisodeCard` first
would guarantee a merge conflict with that PR.
**Action:** Revisit the shared-episode-card extraction after the player PR
merges. Until then, refactor only code the player does not touch — check the
player branch's diff before choosing a cleanup target in `App.tsx`.

## 2026-11-22 - EpisodeCard extraction rejected; player-branch deferral expired
**Learning:** The EpisodeList and ArchivePage episode rows look duplicated but differ deliberately in four places — heading level (h3 vs h2, with a comment explaining why), meta composition, conditional description, conditional audio — so a shared EpisodeCard would need four-plus props and call sites as long as the rows: line-neutral with more indirection. Separately, the 2026-11-16 deferral's premise is gone: the player PR (#45) is closed and branch `neon/audio-player` is stale (it predates Compass/Sentinel — no FeedLoadError, timeout, or media allowlist), so there is no in-flight player PR left to conflict with; a future player revival rebases wholesale regardless.
**Action:** Do not re-litigate the EpisodeCard extraction each run — revisit only if a third episode-row use appears. Treat a closed-PR stale branch as no conflict gate; check branch and PR state, not just the journal, before deferring a cleanup.

## 2026-11-24 - One stray comma widened `Show` to include `undefined`
**Learning:** A `},,` elision at the end of the `SHOWS` array in `site/src/App.tsx` made the array sparse (length 7, hole at index 6), so `type Show = (typeof SHOWS)[number]` included `undefined` — and every use site grew a non-null assertion to paper over it (`props.show!` ×3, `show!` in the home map, `s!.slug` in two `find` calls, `show!.slug`/`show!.name` in the upload options). The assertions looked like seven separate strictness nits; they were one typo. oxlint flags the comma directly (`no-sparse-arrays`), so the linter already points at the root cause. Caution: oxlint's other App.tsx warning (`no-non-null-asserted-optional-chain` on `file?.size!`) conflicts with tsc — removing that assertion fails the build with TS18048, so it stays.
**Action:** When one type accumulates a cluster of `!` assertions, check the array literal / type source for an elision hole first instead of cleaning the use sites one by one. Run `oxlint src` — a `no-sparse-arrays` hit is the giveaway.

## 2026-11-26 - A stale branch merge reverted the #145 assertion cleanup
**Learning:** PR #145 (merged 2026-11-24) removed the sparse-comma `Show` widening and every `!` it had forced — but the in-site player PR #155 was branched before #145 and merged after it, so its merge silently restored `props.show!` ×3, the Home `show!`, and the UploadPage `s!.slug`/`show!.slug` forms, and added new ones in `latestTrack`/`LatestLine`. A merged cleanup is not durable against a long-lived branch that predates it; the assertions looked like a fresh smell, but they were a merge regression. The open Gardener duplicate #149 (same cleanup, branched pre-#145) is now unmergeable (dirty) for the same reason.
**Action:** After any big branch merges, re-check the files it touched for cleanups it may have reverted — `grep` for the removed pattern rather than trusting the merged PR. When a cleanup PR and a feature branch touch the same lines, the cleanup goes after the feature lands, or it gets re-done.

## 2026-11-27 - node --test needs `.ts` on cross-module imports; Vite does not
**Learning:** Adding `import { formatDuration } from './format'` to `lib/player.ts` kept the build (`tsc -b && vite build`) and oxlint green, but `npm test` failed with `ERR_MODULE_NOT_FOUND` — Node's type-stripping ESM resolver needs the explicit extension, while Vite/tsc resolve extensionless imports. The sneaky part is that lint and build both pass, so only the suite catches it. The test files already use the `.ts` form (`from './player.ts'`).
**Action:** Any import added to a file covered by `node --test` must use the `./x.ts` form. After adding a cross-module import, verify with `npm test`, not just the build.

## 2026-12-02 - Brief paths go stale when the repo restructures; verify the live tree first
**Learning:** This run's brief still said the code lives under `site/` (Vite, build `tsc -b && vite build`), but PR #203 (2026-12-01, "One home") moved the site to `Archive/old-website-site/` and the live code to `Website/` (Next.js: `next build`, `tsc --noEmit`, `node --test`). The same-day Steward PR #206 was branched pre-restructure and edits `site/src/App.tsx`, a path main no longer has, so it cannot land as opened. The journal's own history is also written against the old `site/` paths.
**Action:** Before choosing a cleanup target, list the repo root at main and read the live `package.json` — never trust the brief's paths or scripts. Treat any open PR branched before a restructure as suspect until its paths are re-checked against main.
