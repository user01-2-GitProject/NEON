const { test } = require("node:test");
const assert = require("node:assert/strict");

// PR #240 added these headers after a live check found the app serving
// none of them (only Vercel's default HSTS) — any site could frame the app
// and MIME sniffing was unmitigated. Nothing else pins them, so a refactor
// that drops headers() or one header would ship silently.
async function securityHeaders() {
  const { default: config } = await import("../next.config.mjs");
  const entries = await config.headers();
  const all = entries.find((e) => e.source === "/:path*");
  assert.ok(all, "headers() must cover /:path*");
  return new Map(all.headers.map((h) => [h.key, h.value]));
}

test("serves the five security headers on every path", async () => {
  const headers = await securityHeaders();
  assert.equal(headers.size, 5);
  assert.equal(headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(headers.get("X-Frame-Options"), "DENY");
  assert.equal(headers.get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.equal(headers.get("Permissions-Policy"), "camera=(), microphone=(), geolocation=()");
  assert.equal(
    headers.get("Content-Security-Policy"),
    "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
  );
});

test("CSP blocks framing and plugins, and upgrade-insecure-requests stays out", async () => {
  const headers = await securityHeaders();
  const csp = headers.get("Content-Security-Policy");
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  // Deliberately removed 2026-12-05: it breaks the plain-HTTP smoke test.
  // Re-add only alongside an HTTPS smoke-test setup.
  assert.doesNotMatch(csp, /upgrade-insecure-requests/);
});
