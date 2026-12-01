/* Compass (observability): no analytics vendor, no backend — telemetry
   stays on the visitor's own device. Each event is one structured JSON
   line on the console, and the last 50 sit in sessionStorage under
   'neon:telemetry' for pasting into a bug report. Nothing leaves the
   browser; only the page path is recorded, never the query string. */

const KEY = 'neon:telemetry'
const MAX_EVENTS = 50

export type TelemetryFields = Record<string, string | number | boolean>

export function recordEvent(event: string, fields: TelemetryFields = {}): void {
  const entry = { event, at: new Date().toISOString(), page: window.location.pathname, ...fields }
  try {
    const prev = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as unknown[]
    prev.push(entry)
    sessionStorage.setItem(KEY, JSON.stringify(prev.slice(-MAX_EVENTS)))
  } catch {
    /* Storage unavailable (private mode) — the console line still lands. */
  }
  console.info(`[neon] ${JSON.stringify(entry)}`)
}

/* Page-load timing: feed timing is measured, page timing is not — the
   team has no number for how slow the site feels to a real visitor.
   Called on the window load event, when performance.now() covers the
   whole load from navigation start; one event per page load, page path
   already on the entry. */
export function recordPageLoad(): void {
  recordEvent('page_load', { durationMs: Math.round(performance.now()) })
}

/* Uncaught JS errors are otherwise invisible: the app has no error
   boundary and no window error handler, so a render throw or a
   rejected promise leaves no signal — the page just breaks. The
   message is truncated (a long message is usually a URL or a stack
   trace, not a diagnosis) and repeats of the same message are
   dropped, so one broken page cannot flood the 50-event buffer. */
const MAX_JS_ERROR_MESSAGE = 120
const seenJsErrors = new Set<string>()

export function recordJsError(kind: 'error' | 'rejection', message: string): void {
  const short = message.slice(0, MAX_JS_ERROR_MESSAGE)
  if (seenJsErrors.has(short)) return
  seenJsErrors.add(short)
  recordEvent('js_error', { kind, message: short })
}

/* A play that stops without ending: play vs. ended is only a binary
   completion rate — 100 plays and 5 ends could be 95 instant bounces
   or 95 near-finishes. The position at the stop is the listen depth.
   'pagehide' means leaving the page, not quitting: a visitor who
   navigates on and resumes is continuing, so read a pagehide stop
   next to the next page's episode_play. One event per episode per
   page load, so a stop cannot flood the buffer. */
const abandonedPlays = new Set<string>()

export function recordPlayAbandoned(
  src: string, show: string, listenedSeconds: number,
  durationSeconds: number | null, reason: 'closed' | 'pagehide' | 'switched',
): void {
  if (abandonedPlays.has(src)) return
  abandonedPlays.add(src)
  recordEvent('episode_play_abandoned', {
    show,
    listenedSeconds,
    ...(durationSeconds != null ? { durationSeconds } : {}),
    reason,
  })
}
