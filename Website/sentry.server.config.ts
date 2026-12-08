// Server-side error reporting. Production runs only on Cloudflare Workers,
// where the worker entry (worker.ts) initialises @sentry/cloudflare and
// installs globalThis.__neonCaptureException. This file deliberately does NOT
// import @sentry/nextjs: on Workers that SDK (plus OpenTelemetry) was bundled
// four times into the worker and pushed deploy startup over Cloudflare's CPU
// limit (Dec 7 2026). Outside Workers (next dev, tests) there is no hook, so
// nothing is reported and no network calls are made.

type CaptureHook = (err: unknown, hint?: { tags?: Record<string, string> }) => void;

// Route Handlers catch their own errors so they can return friendly messages.
// Call this from those catch blocks to keep the original error in Sentry.
export function captureServerException(err: unknown, context?: string): void {
  const capture = (globalThis as { __neonCaptureException?: CaptureHook }).__neonCaptureException;
  if (!capture) return;
  capture(err, { tags: { context: context ?? "server" } });
}
