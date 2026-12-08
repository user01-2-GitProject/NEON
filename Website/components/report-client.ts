// Browser error reporting without importing @sentry/nextjs. The SDK is loaded
// only by instrumentation-client.ts (sentry.client.config.ts), which installs
// globalThis.__neonClientCapture in production when a DSN is set. Importing
// the SDK here instead would also bundle it into the server (SSR) worker.
type ClientCapture = (err: unknown, hint?: { extra?: Record<string, unknown> }) => void;

export function reportClientError(err: unknown, extra?: Record<string, unknown>): void {
  const capture = (globalThis as { __neonClientCapture?: ClientCapture }).__neonClientCapture;
  if (capture) capture(err, extra ? { extra } : undefined);
}
