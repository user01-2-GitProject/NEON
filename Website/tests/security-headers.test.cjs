const { test } = require("node:test");
const assert = require("node:assert/strict");

// PR #240 added these headers after a live check found the app serving
// none of them (only Vercel's default HSTS) — any site could frame the app
// and MIME sniffing was unmitigated. Nothing else pins them, so a refactor
// that drops headers() or one header would ship silently.
// The headers a path gets. The players other sites show (/embed/, tested in
// share-embeds.test.cjs) are the only pages without the two framing ones.
async function securityHeaders(path = "/settings") {
  const { default: config } = await import("../next.config.mjs");
  const entries = await config.headers();
  assert.deepEqual(entries.map((e) => e.source), ["/:path*", "/voices/donate", "/((?!embed/).*)"]);
  const hit = entries.filter((e) => e.source === "/:path*" || new RegExp(`^${e.source}$`).test(path));
  return new Map(hit.flatMap((e) => e.headers).map((h) => [h.key, h.value]));
}

test("a player keeps the other three", async () => {
  assert.deepEqual([...(await securityHeaders("/embed/live")).keys()], ["X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"]);
});

test("serves the five security headers on every other path", async () => {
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

test("only the page where people donate their voice may use the microphone", async () => {
  assert.equal((await securityHeaders("/voices/donate")).get("Permissions-Policy"), "camera=(), microphone=(self), geolocation=()");
  for (const path of ["/voices", "/voices/donated", "/voices/check", "/live"]) assert.match((await securityHeaders(path)).get("Permissions-Policy"), /microphone=\(\)/);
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
