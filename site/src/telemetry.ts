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

/* Uncaught exceptions and unhandled rejections are otherwise invisible:
   no error boundary, no reporting. Message only — stacks can carry page
   state, and the message names the failure. */
export function installErrorTelemetry(): void {
  window.addEventListener('error', (e) => {
    if (e.target === window) recordEvent('js_error', { message: e.message })
  })
  window.addEventListener('unhandledrejection', (e) => {
    recordEvent('js_error', { message: String(e.reason instanceof Error ? e.reason.message : e.reason) })
  })
}
