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
