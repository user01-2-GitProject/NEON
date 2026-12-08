const { test } = require("node:test");
const assert = require("node:assert/strict");

// Server and browser error reporting go through globals that the Sentry
// entries install (worker.ts / sentry.client.config.ts), so app code never
// imports a Sentry SDK itself.

test("captureServerException forwards to the Workers hook with a context tag", async () => {
  const { captureServerException } = await import("../sentry.server.config.ts");
  const seen = [];
  globalThis.__neonCaptureException = (err, hint) => seen.push({ err, hint });
  try {
    const err = new Error("boom");
    captureServerException(err, "generateEpisode");
    captureServerException(err);
    assert.deepEqual(seen, [
      { err, hint: { tags: { context: "generateEpisode" } } },
      { err, hint: { tags: { context: "server" } } },
    ]);
  } finally {
    delete globalThis.__neonCaptureException;
  }
});

test("captureServerException is a silent no-op without the hook (dev, tests)", async () => {
  const { captureServerException } = await import("../sentry.server.config.ts");
  assert.doesNotThrow(() => captureServerException(new Error("x"), "ctx"));
});

test("reportClientError forwards extras to the browser hook and is a no-op without it", async () => {
  const { reportClientError } = await import("../components/report-client.ts");
  assert.doesNotThrow(() => reportClientError(new Error("no hook")));
  const seen = [];
  globalThis.__neonClientCapture = (err, hint) => seen.push({ err, hint });
  try {
    const err = new Error("bad response");
    reportClientError(err, { context: "run-status", status: 502 });
    assert.deepEqual(seen, [{ err, hint: { extra: { context: "run-status", status: 502 } } }]);
  } finally {
    delete globalThis.__neonClientCapture;
  }
});
