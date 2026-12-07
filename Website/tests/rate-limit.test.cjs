const { test } = require("node:test");
const assert = require("node:assert/strict");

test("allows 5 attempts per minute per key, rejects the 6th", async () => {
  const { createRateLimiter } = await import("../lib/rate-limit.ts");
  let now = 1_000_000;
  const limiter = createRateLimiter({ limit: 5, windowMs: 60_000, now: () => now });
  for (let i = 0; i < 5; i++) assert.equal(limiter.hit("1.2.3.4").ok, true);
  const sixth = limiter.hit("1.2.3.4");
  assert.equal(sixth.ok, false);
  assert.ok(sixth.retryAfterSeconds > 0 && sixth.retryAfterSeconds <= 60);
  // Other IPs are unaffected.
  assert.equal(limiter.hit("5.6.7.8").ok, true);
  // After the window passes, the key is allowed again.
  now += 60_001;
  assert.equal(limiter.hit("1.2.3.4").ok, true);
});

test("evicts the oldest keys past maxKeys so memory stays bounded", async () => {
  const { createRateLimiter } = await import("../lib/rate-limit.ts");
  const limiter = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2, now: () => 0 });
  limiter.hit("a"); limiter.hit("b"); limiter.hit("c");
  assert.equal(limiter.size(), 2);
  assert.equal(limiter.hit("a").ok, true, "a was evicted, so it starts fresh");
});

test("clientIp reads the first x-forwarded-for hop, then x-real-ip", async () => {
  const { clientIp } = await import("../lib/rate-limit.ts");
  assert.equal(clientIp(new Request("http://x", { headers: { "x-forwarded-for": "9.9.9.9, 10.0.0.1" } })), "9.9.9.9");
  assert.equal(clientIp(new Request("http://x", { headers: { "x-real-ip": "8.8.8.8" } })), "8.8.8.8");
  assert.equal(clientIp(new Request("http://x")), "unknown");
});

test("createLimiter uses the Cloudflare binding when present and blocks when it says no", async () => {
  const { createLimiter } = await import("../lib/rate-limit.ts");
  const seen = [];
  let allow = true;
  const binding = { limit: async ({ key }) => { seen.push(key); return { success: allow }; } };
  const limiter = createLimiter("AUTH_RATE_LIMIT", { getBinding: async (name) => (name === "AUTH_RATE_LIMIT" ? binding : null) });
  assert.deepEqual(await limiter.hit("google:1.2.3.4"), { ok: true, retryAfterSeconds: 0 });
  allow = false;
  assert.deepEqual(await limiter.hit("google:1.2.3.4"), { ok: false, retryAfterSeconds: 60 });
  assert.deepEqual(seen, ["google:1.2.3.4", "google:1.2.3.4"]);
});

test("createLimiter falls back to a local window without the binding (dev and tests)", async () => {
  const { createLimiter, LIMITS } = await import("../lib/rate-limit.ts");
  const limiter = createLimiter("EMAIL_RATE_LIMIT", { getBinding: async () => null, now: () => 0 });
  for (let i = 0; i < LIMITS.EMAIL_RATE_LIMIT.limit; i++) assert.equal((await limiter.hit("email:a@x.com")).ok, true);
  assert.equal((await limiter.hit("email:a@x.com")).ok, false);
});

test("createLimiter doesn't fail open when the binding throws", async () => {
  const { createLimiter, LIMITS } = await import("../lib/rate-limit.ts");
  const binding = { limit: async () => { throw new Error("unavailable"); } };
  const limiter = createLimiter("AUTH_RATE_LIMIT", { getBinding: async () => binding, now: () => 0 });
  for (let i = 0; i < LIMITS.AUTH_RATE_LIMIT.limit; i++) await limiter.hit("k");
  assert.equal((await limiter.hit("k")).ok, false);
});

test("clientIp trusts CF-Connecting-IP over a spoofable X-Forwarded-For", async () => {
  const { clientIp } = await import("../lib/rate-limit.ts");
  const req = new Request("http://x", { headers: { "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "6.6.6.6" } });
  assert.equal(clientIp(req), "1.1.1.1");
});

test("wrangler.jsonc declares every limiter the code uses, with matching limits", async () => {
  const { LIMITS } = await import("../lib/rate-limit.ts");
  const fs = require("node:fs");
  const raw = fs.readFileSync(require("node:path").join(__dirname, "..", "wrangler.jsonc"), "utf8");
  const json = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ""));
  const byName = Object.fromEntries(json.ratelimits.map((r) => [r.name, r]));
  const ids = new Set();
  for (const [name, { limit, periodSeconds }] of Object.entries(LIMITS)) {
    assert.ok(byName[name], `${name} missing from wrangler.jsonc`);
    assert.equal(byName[name].simple.limit, limit, name);
    assert.equal(byName[name].simple.period, periodSeconds, name);
    ids.add(byName[name].namespace_id);
  }
  assert.equal(ids.size, Object.keys(LIMITS).length, "each limiter needs its own namespace_id");
});

test("no route still uses the in-memory limiter directly", async () => {
  const { execSync } = require("node:child_process");
  const out = execSync("grep -rln 'createRateLimiter' app || true", { cwd: require("node:path").join(__dirname, ".."), encoding: "utf8" });
  assert.equal(out.trim(), "");
});
