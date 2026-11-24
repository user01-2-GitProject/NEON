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
