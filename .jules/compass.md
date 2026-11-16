# Compass 📊 — Journal

Critical observability learnings only. Routine instrumentation is not
journaled.

## 2026-11-16 - The site's only live data path failed silently

**Learning:** The site's single dynamic data path — `fetchEpisodes()` in
`site/src/App.tsx`, which fetches each show's RSS feed at runtime — threw
its errors away: `useEpisodes` swallowed the rejection with no message,
status, feed, or timing, and there was no error handler, logging call, or
analytics sink anywhere in the repo. A broken or slow feed was
indistinguishable from "no episodes yet", and a dead audio file failed
silently inside the native `<audio>` controls. The first fix was a
vendor-free one: structured `feed_fetch` / `audio_error` / `js_error`
events to the console plus a 50-event ring buffer in sessionStorage
(`neon:telemetry`), so a listener can paste diagnostics with a bug report.
**Action:** When a codebase has no observability at all, instrument the
one runtime dependency that can take the page down before adding any
product analytics — and record the sink's limits honestly in the PR
(console + sessionStorage is diagnosable, not aggregatable) instead of
pretending it is a metrics pipeline.
