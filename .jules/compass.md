# Compass 📊 — Journal

Critical observability learnings only. Routine instrumentation is not
journaled.

## 2026-11-16 - The site's whole conversion funnel was unmeasured

**Learning:** Every listen action on the site leaves the site — Apple
Podcasts, Spotify, YouTube, TuneIn, RSS, the socials — and nothing
recorded which destination a visitor chose, from which show. The team
could see episode counts and feed health, but not whether the site was
actually sending listeners anywhere. The fix is one `outbound_click`
event (destination + show slug + page, no PII) on the subscribe row,
social icons, and footer links, using a vendor-free console +
sessionStorage sink that stays on the visitor's own device.
**Action:** When a site's purpose is sending people elsewhere, instrument
the exits before anything else — a page that converts to nothing
measurable is flying blind even when its own systems look healthy.

## 2026-11-17 - The funnel was wired on one row and blind everywhere else

**Learning:** `outbound_click` covered only the subscribe row, social
icons, and footer — so the dashboard (the page that lists every show's
Apple / Spotify / YouTube / RSS link), the three Apple channel links,
the failed-feed Apple fallback, and both mailto exits sent visitors out
with no signal. The funnel metric undercounted precisely where intent
was highest, and the fallback click — the one that says a broken feed
still converted — was invisible. A funnel event is only trustworthy if
every exit on every page fires it.
**Action:** When adding an exit event, grep every `<a href` in the app
for external, mailto, and sms targets and wire them all in the same
pass; re-grep after any page is added or reworked.

## 2026-11-18 - The graceful feed fallback hid the outage

**Learning:** Every episode list reads its show's RSS feed, and when
the fetch fails the page renders a working Apple Podcasts link instead
— so a broken feed looked like a working page and the team had no
signal at all: no event, no reason, and nothing in any log a parse
failure or a visitor-side network failure would reach. The fallback
click was tracked, but the failure behind it was not.
**Action:** A graceful degradation that swallows its own error needs a
failure event with a machine-readable reason (`network`, `parse`,
`http_<status>`) shipped with the fallback — otherwise the fallback's
success hides the breakage it exists for.

## 2026-11-18 - The funnel measured exits; on-site listening was invisible

**Learning:** Every listen action that leaves the site fires
`outbound_click`, but the site's own `<audio>` players — the only
listening that happens on the page — fired nothing at all, neither
plays nor media failures. A visitor could press play on a show page
or the archive and leave no signal, and a dead audio file failed
silently inside the player. A funnel that only measures exits
undercounts listening exactly where the site hosts it itself.
**Action:** When a page hosts its own media, instrument the player
alongside the exits: one play event per player per page load
(pause/resume must not re-fire) and one failure event carrying the
media error code, so on-site listening and broken files are visible
without flooding the session buffer.

## 2026-11-22 - The comment said feed timing was measured; it wasn't

**Learning:** telemetry.ts's recordPageLoad comment asserts "feed timing
is measured" — but no feed-load timing event existed anywhere in the
app. Only failures were recorded (`feed_load_failed` with a reason). A
feed that loaded in 9.5s every time, just under the 10s timeout, looked
identical to one that loaded in 200ms, and a feed that parsed to zero
episodes was indistinguishable from a healthy one. The team could have
concluded feeds were timed and healthy from a comment, not from data.
**Action:** When a comment claims a signal exists, grep for the event
name before trusting it — and record the success case (duration +
episode count) next to every failure event, so degradation and empty
results are visible before they become outages. Measure the fetch
where it happens (`fetchEpisodes`), not in the hook: any extra
statement in the `useEpisodes` effect body trips oxlint's
react(immutability) rule on the `alive` cleanup flag, while the
fetcher can time itself and hand the duration back with the result.
The failure event stays as it is — its reason code already separates
a timeout (~10s) from a fast refusal.

## 2026-11-28 - The test suite named an event the app never fired

**Learning:** `telemetry.test.ts` called `recordEvent('js_error', ...)`
as a throwaway example, so the event name existed in the repo and a
grep for it returned a hit — but no production code ever recorded a
`js_error`: no error boundary, no window error handler, no
`unhandledrejection` handler. A render throw or a rejected promise
broke the page in total silence while the codebase looked instrumented
for it. The fix wires the source next to the sink: `window` error +
`unhandledrejection` listeners in `main.tsx` feeding a new
`recordJsError` that truncates the message to 120 chars and drops
repeats of the same message, so one broken page cannot flood the
50-event buffer.
**Action:** When an event name appears only in a test's example payload,
treat it as uninstrumented until a production call site exists — grep
the event name outside `*.test.ts` before trusting it.

## 2026-11-29 - The completion rate was binary: bounces and near-finishes looked identical

**Learning:** `episode_play` vs. `episode_play_ended` gives a completion rate, but nothing
recorded how far a listener got when playback stopped without ending — 100 plays and 5 ends
could be 95 instant bounces or 95 near-finishes, and the team could not tell which. The fix
records `episode_play_abandoned` once per played episode per page load, with `listenedSeconds`,
`durationSeconds`, and the reason it stopped (`closed` / `switched` / `pagehide`). The
`pagehide` reason needs care: a visitor who navigates to another NEON page mid-episode and
resumes the same episode there is continuing, not quitting — read a `pagehide` stop next to the
next page's `episode_play` for the same episode.
**Action:** When a success/failure pair gives only a binary rate, record the position at the
stop too — the depth distribution behind a rate is what turns it into a decision. And when one
stop reason can mean two opposite things (left vs. continued elsewhere), name the mechanism in
the event and document how to join it, or the metric will be misread.

## 2026-12-03 - Friendly errors are invisible on both sides

**Learning:** `readJson` in `components/generation-client.ts` only
captures to Sentry when an API response is NOT JSON carrying an error
string — a friendly `{ error }` JSON response throws the message with no
capture. So a route that only `console.error`s and returns a friendly
error is invisible in Sentry from the server AND the client: the narrate
route's TTS failure and the splice route's voice/ffmpeg failures left no
signal anywhere except Cloud Run stdout. The shared-sanitizer fix covered
every route that calls `sanitizeError`, but these three catches never
called it. A client-side capture that only fires on unexpected shapes is
not coverage for expected-shape failures.
**Action:** When a route returns a friendly error, check whether either
side reports it: the server catch must call the reporting helper (not just
`console.error`), because the client's friendly-error path throws before
any capture. Audit friendly-error returns the same way as console-only
catches.

## 2026-12-04 - The sanitizer promised Sentry; only the generate route delivered

**Learning:** `sanitizeError` is the shared funnel every server route uses for errors, and the splice route's comments say calling it reports voice/ffmpeg failures to Sentry — but it only ever `console.error`d. Only the generate route paired it with an explicit `captureServerException`, so every other friendly-error response (audio generation, splice lookup/read/save, preview, regenerate, episode patch, tricky-words) was invisible in Sentry and left no signal anywhere except Cloud Run stdout. A comment claiming a signal exists is not coverage; the one route that did capture proved the pattern, and the rest silently didn't follow it.
**Action:** When a shared error helper exists, put the reporting in the helper, not in one caller — then delete the redundant per-route capture so the same error is never reported twice, and pin the invariant in a static test (helper captures; routes don't) so a future route can't silently opt out.

## 2026-12-07 - A 202 answer means the route can never report the failure

**Learning:** Both "Make an episode" routes answer 202 and hand the work
to the jobs queue (`enqueueJob`, falling back to `after()` without the
binding), and the queue consumer replays it through `/api/cron/job` into
`runGenerationInBackground` — so when generation fails in the background,
the route's `sanitizeError`, the funnel the Dec 4 fix made authoritative,
structurally cannot see it: the response already left, and the job route
returns `{ ok: true }` without catching anything. The funnel's catch only
`console.error`d and marked the `runs` row failed, so every background
failure (script writer, research, TTS, storage) was invisible in Sentry —
no alert, no grouping, no failure rate for the app's core flow — even
though the run row held the reason. The fix reports from the funnel
itself with a stable context tag (`background generation`, never the run
id — a per-run tag value would explode Sentry tag cardinality), and a
static test pins that the funnel captures and neither route does, so the
same failure is never reported twice.
**Action:** When a route answers 202/accepted and defers work to a queue
or `after()`, the route's error handling is dead for that work — the
background funnel must own the report, with a stable context, and a test
must pin exactly one capture site. A `runs` row is per-run detail, not a
signal: if Sentry can't count it, the team can't see it failing.

## 2026-12-10 - The reaper that buries dead workers never reported the deaths

**Learning:** A worker that dies mid-run throws nothing, so the Dec 7
funnel (`runGenerationInBackground`) and the dispatch settled loop can
never see it — but the cleanup paths still marked the run failed:
`reapStuckRuns` for manual runs (also called by the run-status route)
and the dispatch route's stale-scheduled-run update, both with a timeout
error and no Sentry capture. The only record of a dead worker was the
runs row. The reaper is a failure source in its own right, not just
bookkeeping.
**Action:** When auditing failure paths, check the cleanup/reaper paths
too, not just the throw paths — a `status = 'failed'` write with no
capture next to it is a silent failure. Report from the reaper with a
fixed message and context so Sentry can count dead workers, and let the
`where status = 'running'` clause be the exactly-once guard: a run is
reaped — and reported — only while still running, so a failure the
funnel already captured is never reaped and never reported twice.

## 2026-12-12 - The live channel's funnel swallowed the whole show

**Learning:** `runChannel` is the funnel every NEON Live pass runs through
(wake, bumper voicing, segment top-up, line voicing), and its outer catch
only `console.error`d — while the queue job route answers `{ ok: true }`
regardless and the heartbeat route's own catch only logs too. A channel
pass dying on the model, the database, or voicing left no Sentry signal at
all: the live show could be down with viewers watching and nothing would
count it. Same class as the Dec 7 background-generation funnel, in the
newest feature: the funnel that swallows is the funnel that must report.
Note the remaining hole this does not close: per-line TTS failures return
`false` from `speakTurn` instead of throwing, so they still never reach
this catch.
**Action:** When a feature grows a swallow-everything funnel (queue job,
heartbeat, `after()`), put the capture in the funnel's catch with a stable
context and pin it statically, checking the callers don't also capture.
Audit return-false failure paths separately — a catch-based signal cannot
see failures that are values, not throws.
