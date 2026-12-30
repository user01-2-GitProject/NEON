const { test } = require("node:test");
const assert = require("node:assert/strict");

// The membership settings are read from the real database: none saved, so off.
require("../lib/db.ts").useDriver(require("../lib/db-sqlite.ts").createSqliteClient(":memory:"));
const { generateKeyPairSync, createVerify } = require("node:crypto");

const USER = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TOKEN = "play-token-abcdefghijklmnop";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PEM = privateKey.export({ type: "pkcs8", format: "pem" });
const SA = JSON.stringify({ client_email: "neon-billing@example.iam.gserviceaccount.com", private_key: PEM });

function cfg() {
  return { packageName: "com.needlesslyengineeredonlinenetwork.neon", productId: "neon_glow", clientEmail: "neon-billing@example.iam.gserviceaccount.com", privateKey: PEM };
}

// Pattern-matched fake D1: first regex that matches the query text answers.
function fakeSql(answers = []) {
  const calls = [];
  const fn = async (strings, ...values) => {
    const text = strings.join("?");
    calls.push({ text, values });
    for (const [re, rows] of answers) if (re.test(text)) return typeof rows === "function" ? rows(values) : rows;
    return [];
  };
  fn.calls = calls;
  return fn;
}

const future = new Date(Date.now() + 30 * 864e5).toISOString();
const past = new Date(Date.now() - 864e5).toISOString();

function playSub(over = {}) {
  return {
    subscriptionState: "SUBSCRIPTION_STATE_ACTIVE",
    acknowledgementState: "ACKNOWLEDGEMENT_STATE_PENDING",
    lineItems: [{ productId: "neon_glow", expiryTime: future, autoRenewingPlan: { autoRenewEnabled: true } }],
    ...over,
  };
}

// Fake Google: token endpoint, subscriptionsv2 GET, acknowledge POST.
function fakeGoogle(sub, { subStatus = 200 } = {}) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    if (String(url).startsWith("https://oauth2.googleapis.com/token")) {
      return new Response(JSON.stringify({ access_token: "ya29.test", expires_in: 3600 }), { status: 200 });
    }
    if (String(url).includes("/subscriptionsv2/tokens/")) return new Response(JSON.stringify(sub), { status: subStatus });
    if (String(url).endsWith(":acknowledge")) return new Response("{}", { status: 200 });
    return new Response("nope", { status: 500 });
  };
  fetchFn.calls = calls;
  return fetchFn;
}

test("playConfig needs the service account secret; billing is off until switched on", async () => {
  const pb = await import("../lib/play-billing.ts");
  assert.equal(pb.playConfig({}), null);
  assert.equal(pb.playConfig({ PLAY_SERVICE_ACCOUNT_JSON: "not json" }), null);
  const c = pb.playConfig({ PLAY_SERVICE_ACCOUNT_JSON: SA });
  assert.equal(c.productId, "neon_glow");
  assert.equal(c.packageName, "com.needlesslyengineeredonlinenetwork.neon");
  assert.equal(pb.billingEnabled({ PLAY_SERVICE_ACCOUNT_JSON: SA }), false);
  assert.equal(pb.billingEnabled({ PLAY_SERVICE_ACCOUNT_JSON: SA, PLAY_BILLING_ENABLED: "1" }), true);
  assert.equal(pb.billingEnabled({ PLAY_BILLING_ENABLED: "1" }), false);
});

test("the service-account JWT is RS256-signed with the right claims, and the token is cached", async () => {
  const pb = await import("../lib/play-billing.ts");
  pb.resetTokenCache();
  const google = fakeGoogle(playSub());
  assert.equal(await pb.accessToken(cfg(), google), "ya29.test");
  assert.equal(await pb.accessToken(cfg(), google), "ya29.test");
  assert.equal(google.calls.length, 1, "second call uses the cache");
  const form = new URLSearchParams(google.calls[0].init.body);
  assert.equal(form.get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const [h, c, s] = form.get("assertion").split(".");
  const claims = JSON.parse(Buffer.from(c, "base64url").toString());
  assert.equal(claims.scope, "https://www.googleapis.com/auth/androidpublisher");
  assert.equal(claims.aud, "https://oauth2.googleapis.com/token");
  assert.equal(claims.iss, cfg().clientEmail);
  const v = createVerify("RSA-SHA256");
  v.update(`${h}.${c}`);
  assert.ok(v.verify(publicKey, Buffer.from(s, "base64url")), "signature verifies with the public key");
});

test("entitlement: active, grace and cancelled-until-expiry count; on hold, expired and other products don't", async () => {
  const { entitlementOf } = await import("../lib/play-billing.ts");
  assert.equal(entitlementOf(playSub(), "neon_glow").active, true);
  assert.equal(entitlementOf(playSub({ subscriptionState: "SUBSCRIPTION_STATE_IN_GRACE_PERIOD" }), "neon_glow").active, true);
  assert.equal(entitlementOf(playSub({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED" }), "neon_glow").active, true);
  assert.equal(entitlementOf(playSub({ subscriptionState: "SUBSCRIPTION_STATE_ON_HOLD" }), "neon_glow").active, false);
  assert.equal(entitlementOf(playSub({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED" }), "neon_glow").active, false);
  assert.equal(entitlementOf(playSub({ subscriptionState: "SUBSCRIPTION_STATE_PENDING" }), "neon_glow").active, false);
  const lapsed = playSub({ subscriptionState: "SUBSCRIPTION_STATE_CANCELED", lineItems: [{ productId: "neon_glow", expiryTime: past }] });
  assert.equal(entitlementOf(lapsed, "neon_glow").active, false);
  const other = entitlementOf(playSub({ lineItems: [{ productId: "something_else", expiryTime: future }] }), "neon_glow");
  assert.equal(other.active, false);
  assert.equal(other.productId, null);
  const e = entitlementOf(playSub({ testPurchase: {} }), "neon_glow");
  assert.equal(e.testPurchase, true);
  assert.equal(e.needsAck, true);
  assert.equal(e.autoRenewing, true);
});

test("verify binds the token to the caller, acknowledges it and turns Plus on", async () => {
  const pb = await import("../lib/play-billing.ts");
  pb.resetTokenCache();
  const accountId = await pb.obfuscatedAccountId(USER);
  assert.match(accountId, /^[0-9a-f]{64}$/);
  const google = fakeGoogle(playSub({ externalAccountIdentifiers: { obfuscatedExternalAccountId: accountId } }));
  const db = fakeSql([[/select user_id from play_subscriptions/, []], [/from play_subscriptions\s+where user_id/, [{ plan: "glow", source: "play" }]]]);
  const out = await pb.syncPurchase(db, cfg(), TOKEN, USER, { fetchFn: google });
  assert.equal(out.userId, USER);
  assert.equal(out.entitlement.active, true);
  const insert = db.calls.find((c) => /insert into play_subscriptions/.test(c.text));
  assert.deepEqual(insert.values.slice(0, 4), [TOKEN, USER, "neon_glow", "SUBSCRIPTION_STATE_ACTIVE"]);
  assert.ok(google.calls.some((c) => c.url.endsWith(`/purchases/subscriptions/neon_glow/tokens/${TOKEN}:acknowledge`)));
  const on = db.calls.find((c) => /update users set is_subscriber = \?/.test(c.text));
  assert.deepEqual(on.values, [1, 0, "play", USER]);
});

test("a token can't be moved to another account", async () => {
  const pb = await import("../lib/play-billing.ts");
  pb.resetTokenCache();
  // Already bound to someone else.
  let db = fakeSql([[/select user_id from play_subscriptions/, [{ user_id: OTHER }]]]);
  await assert.rejects(pb.syncPurchase(db, cfg(), TOKEN, USER, { fetchFn: fakeGoogle(playSub()) }), (e) => e.status === 409);
  // Bought with another account's id.
  const otherId = await pb.obfuscatedAccountId(OTHER);
  db = fakeSql([[/select user_id from play_subscriptions/, []]]);
  const google = fakeGoogle(playSub({ externalAccountIdentifiers: { obfuscatedExternalAccountId: otherId } }));
  await assert.rejects(pb.syncPurchase(db, cfg(), TOKEN, USER, { fetchFn: google }), (e) => e.status === 409);
  assert.equal(db.calls.filter((c) => /insert into/.test(c.text)).length, 0);
  // Not our product.
  db = fakeSql();
  await assert.rejects(
    pb.syncPurchase(db, cfg(), TOKEN, USER, { fetchFn: fakeGoogle(playSub({ lineItems: [{ productId: "x", expiryTime: future }] })) }),
    (e) => e.status === 400,
  );
});

test("notifications update the bound user; a resubscribe inherits the old token's owner", async () => {
  const pb = await import("../lib/play-billing.ts");
  pb.resetTokenCache();
  // Expired: no ack, flag cleared (only when Play set it).
  let db = fakeSql([[/select user_id from play_subscriptions/, [{ user_id: USER }]]]);
  let google = fakeGoogle(playSub({ subscriptionState: "SUBSCRIPTION_STATE_EXPIRED", acknowledgementState: "ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED", lineItems: [{ productId: "neon_glow", expiryTime: past }] }));
  await pb.syncPurchase(db, cfg(), TOKEN, null, { fetchFn: google });
  assert.equal(google.calls.filter((c) => c.url.endsWith(":acknowledge")).length, 0);
  const off = db.calls.find((c) => /is_subscriber = 0/.test(c.text));
  assert.match(off.text, /plus_source is not null/);

  // New token linked to an old one.
  db = fakeSql([
    [/where purchase_token = \? limit 1/, (values) => (values[0] === "old-token-1234567890" ? [{ user_id: USER }] : [])],
    [/from play_subscriptions\s+where user_id/, [{ plan: "glow", source: "play" }]],
  ]);
  google = fakeGoogle(playSub({ linkedPurchaseToken: "old-token-1234567890" }));
  const out = await pb.syncPurchase(db, cfg(), TOKEN, null, { fetchFn: google });
  assert.equal(out.userId, USER);
  assert.ok(db.calls.some((c) => /state = 'SUPERSEDED'/.test(c.text) && c.values[0] === "old-token-1234567890"));

  // Unknown token, nothing linked: ignored.
  db = fakeSql();
  const none = await pb.syncPurchase(db, cfg(), TOKEN, null, { fetchFn: fakeGoogle(playSub()) });
  assert.equal(none.userId, null);
  assert.equal(db.calls.filter((c) => /insert into/.test(c.text)).length, 0);
});

test("RTDN parsing and the shared secret", async () => {
  const { parseRtdn, sameSecret } = await import("../lib/play-billing.ts");
  const data = Buffer.from(JSON.stringify({ packageName: "p", subscriptionNotification: { purchaseToken: "t", notificationType: 4 } })).toString("base64");
  assert.deepEqual(parseRtdn({ message: { data } }), { purchaseToken: "t", packageName: "p" });
  const ping = Buffer.from(JSON.stringify({ packageName: "p", testNotification: { version: "1.0" } })).toString("base64");
  assert.equal(parseRtdn({ message: { data: ping } }), null);
  assert.equal(parseRtdn({ message: { data: "!!!" } }), null);
  assert.equal(parseRtdn(null), null);
  assert.equal(sameSecret("abc", "abc"), true);
  assert.equal(sameSecret("abc", "abd"), false);
  assert.equal(sameSecret("abc", undefined), false);
  assert.equal(sameSecret(null, null), false);
});

test("each plan has its own show and monthly episode caps", async () => {
  const { checkShowCreation, checkGeneration, withPaid, planScheduledRuns } = await import("../lib/limits.ts");
  const { PLAN_CAPS } = await import("../lib/plans.ts");
  const flags = { free: {}, light: { is_lights: 1 }, glow: { is_subscriber: 1 } };
  const dbFor = (plan, count) =>
    fakeSql([
      [/is_lights from users/, [flags[plan]]],
      [/app_settings/, []],
      [/from runs r/, [{ episodes: count, cost_cents: 0 }]],
      [/count\(\*\)/, [{ n: count }]],
    ]);
  for (const [plan, shows, episodes] of [["free", 1, 3], ["light", 3, 12], ["glow", 5, 30]]) {
    const subject = { userId: USER, isOwner: false };
    assert.equal((await checkShowCreation(dbFor(plan, shows - 1), subject)).allowed, true, plan);
    assert.equal((await checkShowCreation(dbFor(plan, shows), subject)).allowed, false, plan);
    assert.equal((await checkGeneration(dbFor(plan, episodes - 1), subject)).allowed, true, plan);
    assert.equal((await checkGeneration(dbFor(plan, episodes), subject)).allowed, false, plan);
  }
  const full = await checkShowCreation(dbFor("glow", 5), { userId: USER, isOwner: false });
  assert.match(full.reason, /NEON Glow accounts can have 5 shows/);

  // A paid cap never lowers a free cap someone raised.
  assert.equal(withPaid({ episodesPerMonth: 50, costCentsPerMonth: 10 }, PLAN_CAPS.glow).episodesPerMonth, 50);

  const plan = planScheduledRuns(
    [
      { runId: "a", subject: { userId: USER, isOwner: false, plan: "light" } },
      { runId: "b", subject: { userId: OTHER, isOwner: false, plan: "free" } },
    ],
    new Map([[USER, { episodes: 3, costCents: 0 }], [OTHER, { episodes: 3, costCents: 0 }]]),
    PLAN_CAPS,
  );
  assert.deepEqual(plan.allowed, ["a"]);
});

test("routes: verify is self-service for members, RTDN is public but secret-checked", async () => {
  const { isSelfServicePath, bearerRequestAllowed } = await import("../lib/api-tokens.ts");
  assert.equal(isSelfServicePath("/api/billing/play/verify"), true);
  assert.equal(
    bearerRequestAllowed({ scope: "read_write", role: "member", ownerApproved: false, method: "POST", pathname: "/api/billing/play/verify" }),
    true,
  );
  assert.equal(isSelfServicePath("/api/billing/play/rtdn"), false);
  const fs = require("node:fs");
  const mw = fs.readFileSync("middleware.ts", "utf8");
  assert.match(mw, /pathname === "\/api\/billing\/play\/rtdn" && req.method === "POST"/);
  const rtdn = fs.readFileSync("app/api/billing/play/rtdn/route.ts", "utf8");
  assert.match(rtdn, /sameSecret\(new URL\(req\.url\)\.searchParams\.get\("token"\), secret\)/);
  const cron = fs.readFileSync("app/api/cron/dispatch/route.ts", "utf8");
  assert.match(cron, /sweepLapsedPlans\(sql\)/);
});
