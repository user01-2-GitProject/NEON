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
