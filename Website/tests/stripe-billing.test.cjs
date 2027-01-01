const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const WHSEC = "whsec_test";
const CFG = { secretKey: "rk_test_x", webhookSecret: WHSEC, livemode: false };
const USER = { id: "u1", email: "buyer@example.com" };
const soon = () => Math.floor(Date.now() / 1000) + 30 * 86400;

async function freshDb() {
  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email) values ('u1', 'buyer@example.com'), ('u2', 'other@example.com')`;
  return sql;
}

// The parts of a real sandbox subscription (API 2026-12-16.endive) we read.
function subscription(over = {}, item = {}) {
  return {
    id: "sub_1", object: "subscription", customer: "cus_1", status: "active", livemode: false, cancel_at: null,
    items: { data: [{ current_period_end: soon(), price: { product: "neon_glow" }, ...item }] },
    ...over,
  };
}

// A stand-in for api.stripe.com that keeps the subscription it's given.
function fakeStripe(state = {}) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace("/v1/", "");
    const method = init.method ?? "GET";
    calls.push({ method, path, query: u.searchParams, body: new URLSearchParams(init.body), headers: init.headers });
    const ok = (body) => new Response(JSON.stringify(body));
    if (state.down) return new Response(JSON.stringify({ error: { message: "down" } }), { status: 500 });
    if (path === "prices" && state.noPrices) return new Response(JSON.stringify({ error: { code: "more_permissions_required", message: "Permission denied." } }), { status: 403 });
    if (path === "prices") {
      const key = u.searchParams.get("lookup_keys[0]");
      return ok({ data: [{ id: `price_${key}`, product: key.replace("_monthly", ""), unit_amount: state.cents ?? 499, currency: "usd" }] });
    }
    if (path === "customers" && method === "POST") return ok({ id: "cus_1" });
    if (path.startsWith("customers/") && method === "DELETE") {
      return state.customerGone
        ? new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404 })
        : ok({ id: "cus_1", deleted: true });
    }
    if (path === "checkout/sessions" && method === "GET") return ok({ data: state.open ?? [] });
    if (path === `coupons/NEON_FOUNDING50`) {
      if (state.couponMissing) return new Response(JSON.stringify({ error: { code: "resource_missing", message: "No such coupon: 'NEON_FOUNDING50'" } }), { status: 404 });
      if (state.couponDenied) return new Response(JSON.stringify({ error: { code: "more_permissions_required", message: "Permission denied." } }), { status: 403 });
      return ok(state.coupon ?? { id: "NEON_FOUNDING50", valid: true, times_redeemed: 0, max_redemptions: 50, applies_to: { products: ["neon_creator", "neon_producer"] } });
    }
    if (path === "checkout/sessions") {
      const body = new URLSearchParams(init.body);
      if (state.couponRejected && body.get("discounts[0][coupon]")) {
        return new Response(JSON.stringify({ error: { message: "This coupon cannot be redeemed because it has reached its max redemptions." } }), { status: 400 });
      }
      return ok({ id: "cs_1", url: "https://checkout.stripe.com/c/1", amount_subtotal: state.charges, currency: "usd" });
    }
    if (path.endsWith("/expire")) return ok({});
    if (path === "billing_portal/sessions") return ok({ url: "https://billing.stripe.com/p/1" });
    if (path.startsWith("subscriptions/")) {
      return state.sub ? ok(state.sub) : new Response(JSON.stringify({ error: { code: "resource_missing" } }), { status: 404 });
    }
    throw new Error(`unexpected ${method} ${path}`);
  };
  return { fetchFn, calls, state };
}

const flags = async (sql, id = "u1") => (await sql`select is_subscriber, is_lights, plus_source from users where id = ${id}`)[0];

test("Stripe is off without both secrets, and a sandbox key only sells to owners", () => {
  const { stripeConfig, canBuy } = require("../lib/stripe-billing.ts");
  assert.equal(stripeConfig({}), null);
  assert.equal(stripeConfig({ STRIPE_SECRET_KEY: "rk_live_x" }), null);
  const sandbox = stripeConfig({ STRIPE_SECRET_KEY: "rk_test_x", STRIPE_WEBHOOK_SECRET: "w" });
  const live = stripeConfig({ STRIPE_SECRET_KEY: "rk_live_x", STRIPE_WEBHOOK_SECRET: "w" });
  assert.equal(canBuy(null, true), false);
  assert.equal(canBuy(sandbox, false), false);
  assert.equal(canBuy(sandbox, true), true);
  assert.equal(canBuy(live, false), true);
});

test("checkout sells the right price to a remembered customer and closes older checkouts", async () => {
  const { startCheckout } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const stripe = fakeStripe({ open: [{ id: "cs_old" }] });
  assert.equal(await startCheckout(sql, CFG, USER, "light", "https://neon.test", stripe), "https://checkout.stripe.com/c/1");
  const paths = stripe.calls.map((c) => `${c.method} ${c.path}`);
  assert.deepEqual(paths, ["GET prices", "POST customers", "GET checkout/sessions", "POST checkout/sessions/cs_old/expire", "POST checkout/sessions"]);
  const body = Object.fromEntries(stripe.calls.at(-1).body);
  assert.equal(body.mode, "subscription");
  assert.equal(body.customer, "cus_1");
  assert.equal(body["line_items[0][price]"], "price_neon_light_monthly");
  assert.equal(body.success_url, "https://neon.test/plans?done=1");
  assert.equal(body["automatic_tax[enabled]"], "true");
  assert.equal(body.billing_address_collection, "required");
  assert.equal(body["customer_update[address]"], "auto");
  assert.ok(!Object.keys(body).some((k) => k.startsWith("payment_method_types")));

  await startCheckout(sql, CFG, USER, "glow", "https://neon.test", stripe);
  assert.equal(stripe.calls.filter((c) => c.path === "customers").length, 1, "the customer is reused");
  assert.equal(stripe.calls.at(-1).body.get("automatic_tax[enabled]"), "true");
  assert.equal(stripe.calls.at(-1).body.get("billing_address_collection"), "required");
  assert.equal(stripe.calls.at(-1).body.get("customer_update[address]"), "auto");
});

test("a sandbox customer is never reused with a live key", async () => {
  const { startCheckout, openPortal } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  await startCheckout(sql, CFG, USER, "light", "https://neon.test", fakeStripe());
  const stripe = fakeStripe();
  assert.equal(await openPortal(sql, { ...CFG, livemode: true }, "u1", "https://neon.test", stripe), null);
  assert.equal(stripe.calls.length, 0);
});

test("buy, switch, fail a payment, cancel: the plan follows Stripe, and nobody buys twice", async () => {
  const { startCheckout, syncSubscription, currentSubscription, PurchaseError } = require("../lib/stripe-billing.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const stripe = fakeStripe();
  await startCheckout(sql, CFG, USER, "light", "https://neon.test", stripe);

  stripe.state.sub = subscription({}, { price: { product: "neon_light" } });
  assert.equal(await syncSubscription(sql, CFG, "sub_1", stripe), true);
  assert.equal(await syncSubscription(sql, CFG, "sub_1", stripe), true, "a repeated webhook changes nothing");
  assert.deepEqual({ ...(await flags(sql)) }, { is_subscriber: false, is_lights: true, plus_source: "stripe" });
  assert.equal(await planOf(sql, "u1"), "light");
  assert.equal(await planOf(sql, "u2"), "free");
  await assert.rejects(startCheckout(sql, CFG, USER, "glow", "https://neon.test", stripe), PurchaseError);

  stripe.state.sub = subscription();
  await syncSubscription(sql, CFG, "sub_1", stripe);
  assert.equal(await planOf(sql, "u1"), "glow");
  assert.equal((await flags(sql)).is_lights, false);

  stripe.state.sub = subscription({ status: "past_due", cancel_at: soon() });
  await syncSubscription(sql, CFG, "sub_1", stripe);
  assert.equal(await planOf(sql, "u1"), "glow", "keeps the plan while Stripe retries the card");
  assert.ok((await currentSubscription(sql, CFG, "u1")).endsAt);

  stripe.state.sub = subscription({ status: "canceled" });
  await syncSubscription(sql, CFG, "sub_1", stripe);
  assert.equal(await planOf(sql, "u1"), "free");
  assert.equal(await currentSubscription(sql, CFG, "u1"), null);
  await startCheckout(sql, CFG, USER, "glow", "https://neon.test", stripe); // can come back
});

test("webhooks that finish out of order can't undo a payment or a cancellation", async () => {
  const { startCheckout, syncSubscription } = require("../lib/stripe-billing.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const stripe = fakeStripe();
  await startCheckout(sql, CFG, USER, "glow", "https://neon.test", stripe);
  for (const [status, plan] of [["incomplete", "free"], ["active", "glow"], ["incomplete", "glow"], ["canceled", "free"], ["active", "free"]]) {
    stripe.state.sub = subscription({ status });
    await syncSubscription(sql, CFG, "sub_1", stripe);
    assert.equal(await planOf(sql, "u1"), plan, `after ${status}`);
  }
});

test("subscriptions for unknown customers or products are ignored", async () => {
  const { startCheckout, syncSubscription } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const stripe = fakeStripe({ sub: subscription({ customer: "cus_stranger" }) });
  await startCheckout(sql, CFG, USER, "glow", "https://neon.test", stripe);
  assert.equal(await syncSubscription(sql, CFG, "sub_1", stripe), false);
  stripe.state.sub = subscription({}, { price: { product: "prod_mug" } });
  assert.equal(await syncSubscription(sql, CFG, "sub_1", stripe), false);
  assert.equal((await flags(sql)).is_subscriber, false);
});

test("Stripe and Google Play plans coexist, and the hourly sweep only ends lapsed bought plans", async () => {
  const { refreshUserPlan, sweepLapsedPlans } = require("../lib/entitlements.ts");
  const sql = await freshDb();
  const at = (days) => new Date(Date.now() + days * 864e5).toISOString();
  await sql`insert into play_subscriptions (purchase_token, user_id, product_id, state, expires_at) values ('t', 'u1', 'neon_glow', 'SUBSCRIPTION_STATE_ACTIVE', ${at(5)})`;
  await sql`insert into stripe_subscriptions (subscription_id, user_id, customer_id, plan, status, period_end, livemode) values ('s', 'u1', 'c', 'light', 'active', ${at(5)}, 1)`;
  await refreshUserPlan(sql, "u1");
  assert.deepEqual({ ...(await flags(sql)) }, { is_subscriber: true, is_lights: false, plus_source: "play" });
  await sql`update play_subscriptions set state = 'SUBSCRIPTION_STATE_EXPIRED'`;
  await refreshUserPlan(sql, "u1");
  assert.deepEqual({ ...(await flags(sql)) }, { is_subscriber: false, is_lights: true, plus_source: "stripe" });

  await sql`update users set is_subscriber = 1 where id = 'u2'`; // granted by hand
  await sql`update stripe_subscriptions set period_end = ${at(-1)}`;
  assert.equal(await sweepLapsedPlans(sql), 0, "a late renewal gets 3 days");
  await sql`update stripe_subscriptions set period_end = ${at(-4)}`;
  assert.equal(await sweepLapsedPlans(sql), 1);
  assert.deepEqual({ ...(await flags(sql)) }, { is_subscriber: false, is_lights: false, plus_source: null });
  assert.equal((await flags(sql, "u2")).is_subscriber, true);
});

test("deleting an account cancels its plan first, and stops if Stripe can't confirm", async () => {
  const { startCheckout, deleteStripeCustomer } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const live = { ...CFG, livemode: true };
  await deleteStripeCustomer(sql, null, "u2"); // never bought anything
  await startCheckout(sql, live, USER, "glow", "https://neon.test", fakeStripe());
  const stripe = fakeStripe();
  await deleteStripeCustomer(sql, live, "u1", stripe);
  assert.deepEqual(stripe.calls.map((c) => `${c.method} ${c.path}`), ["DELETE customers/cus_1"]);
  await deleteStripeCustomer(sql, live, "u1", fakeStripe({ customerGone: true }));
  await assert.rejects(deleteStripeCustomer(sql, live, "u1", fakeStripe({ down: true })));
  await assert.rejects(deleteStripeCustomer(sql, null, "u1"), /isn't set up/);
  const route = readFileSync("app/api/me/route.ts", "utf8");
  assert.ok(route.indexOf("await deleteStripeCustomer(") < route.indexOf("await deleteAccount("));
});

// --- the webhook route -------------------------------------------------------

function sign(raw, { secret = WHSEC, t = Math.floor(Date.now() / 1000) } = {}) {
  return `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")}`;
}

function webhookRoute(sql, stripe) {
  const compiled = ts.transpileModule(readFileSync("app/api/billing/stripe/webhook/route.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const lib = require("../lib/stripe-billing.ts");
  const modules = {
    "next/server": require("next/server"),
    "@/lib/db": { sql },
    "@/lib/stripe-billing": { ...lib, stripeConfig: () => CFG, syncSubscription: (db, cfg, id) => lib.syncSubscription(db, cfg, id, stripe) },
    "@/lib/voice-credit-stripe": require("../lib/voice-credit-stripe.ts"),
    "@/sentry.server.config": { captureServerException() {} },
  };
  const exports = {};
  new Function("require", "exports", compiled)((name) => modules[name], exports);
  return (event, opts) => {
    const raw = JSON.stringify(event);
    return exports.POST(new Request("https://neon.test/api/billing/stripe/webhook", { method: "POST", body: raw, headers: { "stripe-signature": sign(raw, opts) } }));
  };
}

test("webhook: signed events switch the plan on; forged, old and unrelated ones do nothing", async () => {
  const { startCheckout } = require("../lib/stripe-billing.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const stripe = fakeStripe({ sub: subscription() });
  await startCheckout(sql, CFG, USER, "glow", "https://neon.test", stripe);
  const post = webhookRoute(sql, stripe);
  const paid = { type: "checkout.session.completed", data: { object: { id: "cs_1", subscription: "sub_1" } } };

  assert.equal((await post(paid, { secret: "whsec_wrong" })).status, 400);
  assert.equal((await post(paid, { t: Math.floor(Date.now() / 1000) - 3600 })).status, 400);
  assert.equal(await planOf(sql, "u1"), "free");
  assert.equal((await post({ type: "invoice.created", data: { object: { id: "in_1" } } })).status, 200);
  assert.equal(await planOf(sql, "u1"), "free");

  assert.equal((await post(paid)).status, 200);
  assert.equal(await planOf(sql, "u1"), "glow");

  stripe.state.sub = null; // Stripe doesn't know it: don't retry forever
  assert.equal((await post({ type: "customer.subscription.updated", data: { object: { id: "sub_x" } } })).status, 200);
  stripe.state.down = true; // Stripe is down: ask for a retry
  assert.equal((await post(paid)).status, 503);
});

test("routes: the webhook is public, buying needs a website sign-in", () => {
  const { isSelfServicePath } = require("../lib/api-tokens.ts");
  assert.equal(isSelfServicePath("/api/billing/stripe/checkout"), true);
  assert.equal(isSelfServicePath("/api/billing/stripe/portal"), true);
  assert.equal(isSelfServicePath("/api/billing/stripe/webhook"), false);
  assert.match(readFileSync("middleware.ts", "utf8"), /pathname === "\/api\/billing\/stripe\/webhook" && req.method === "POST"/);
  for (const r of ["checkout", "portal", "credit"]) {
    assert.match(readFileSync(`app/api/billing/stripe/${r}/route.ts`, "utf8"), /if \(caller\.tokenId\) return/);
  }
});

test("live entitlement refresh and sweep ignore sandbox purchases, preserving valid live plans", async () => {
  const { refreshUserPlan, sweepLapsedPlans } = require("../lib/entitlements.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const future = new Date(Date.now() + 5 * 864e5).toISOString();
  const expired = new Date(Date.now() - 5 * 864e5).toISOString();
  await sql`insert into users (id,email) values ('u3','late@example.test'), ('u4','manual@example.test'), ('u5','play@example.test'), ('u6','liveglow@example.test')`;
  await sql`insert into stripe_subscriptions (subscription_id,user_id,customer_id,plan,status,period_end,livemode) values
    ('test1','u1','testcust1','glow','active',${future},0),
    ('test2','u2','testcust2','glow','active',${future},0),
    ('live2','u2','livecust2','light','active',${future},1),
    ('test3','u3','testcust3','glow','active',${future},0),
    ('live3','u3','livecust3','glow','active',${expired},1),
    ('test5','u5','testcust5','light','active',${future},0),
    ('live6','u6','livecust6','glow','past_due',${future},1)`;
  await sql`insert into play_subscriptions (purchase_token,user_id,product_id,state,expires_at)
    values ('t5','u5','neon_glow','SUBSCRIPTION_STATE_ACTIVE',${future})`;
  // A prior pre-launch sandbox purchase may already have written the cached
  // flags. The scheduled repair must reconcile that cache without a webhook.
  await sql`update users set is_subscriber=1, plus_source='stripe' where id in ('u1','u2','u3','u6')`;
  await sql`update users set is_subscriber=1 where id='u4'`;
  assert.equal(await sweepLapsedPlans(sql, true),3);
  assert.equal(await sweepLapsedPlans(sql, true),0,"a repeated sweep is a no-op");
  for (const [id, expected] of [["u1","free"],["u2","light"],["u3","free"],["u4","glow"],["u6","glow"]]) {
    assert.equal(await planOf(sql,id),expected, "hourly sweep: "+id);
  }
  for (const [id, expected] of [["u1","free"],["u2","light"],["u3","free"],["u4","glow"],["u5","glow"],["u6","glow"]]) {
    await refreshUserPlan(sql,id,true);
    assert.equal(await planOf(sql,id),expected, "refresh: "+id);
  }
});

test("sandbox mode can still exercise purchase and expiry, isolated from live Stripe rows", async () => {
  const { refreshUserPlan, sweepLapsedPlans } = require("../lib/entitlements.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const future = new Date(Date.now() + 5 * 864e5).toISOString();
  const expired = new Date(Date.now() - 5 * 864e5).toISOString();
  await sql`insert into stripe_subscriptions (subscription_id,user_id,customer_id,plan,status,period_end,livemode) values
    ('live1','u1','livecust1','glow','active',${future},1),
    ('test1','u1','testcust1','light','active',${future},0)`;
  assert.equal(await refreshUserPlan(sql,"u1",false),true);
  assert.equal(await planOf(sql,"u1"),"light");
  await sql`update stripe_subscriptions set period_end=${expired} where livemode=0`;
  assert.equal(await sweepLapsedPlans(sql,false),1);
  assert.equal(await planOf(sql,"u1"),"free");
});

test("the configured Stripe key selects entitlement mode; missing or invalid keys never admit sandbox entitlements", async () => {
  const { stripeEntitlementLivemode } = require("../lib/entitlements.ts");
  assert.equal(stripeEntitlementLivemode({ STRIPE_SECRET_KEY: "sk_live_example" }), true);
  assert.equal(stripeEntitlementLivemode({ STRIPE_SECRET_KEY: "rk_test_example" }), false);
  assert.equal(stripeEntitlementLivemode({ STRIPE_SECRET_KEY: "invalid" }), true);
  assert.equal(stripeEntitlementLivemode({}), true);
});

test("sync refuses mode-mismatched Stripe responses or customer records before changing entitlement", async () => {
  const { syncSubscription } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  await sql`insert into stripe_customers (customer_id,user_id,livemode) values ('cus_1','u1',0)`;
  const live = { ...CFG, livemode:true, secretKey:"rk_live_x" };
  assert.equal(await syncSubscription(sql, live, "sub_1", fakeStripe({sub:subscription()})), false);
  assert.equal(await syncSubscription(sql, live, "sub_1", fakeStripe({sub:subscription({livemode:true})})), false);
  assert.equal((await flags(sql)).is_subscriber,false);
  const rows = await sql`select subscription_id from stripe_subscriptions`;
  assert.deepEqual(rows,[]);
});


test("normal refresh and hourly sweep take their mode from the environment", async () => {
  const { refreshUserPlan, sweepLapsedPlans } = require("../lib/entitlements.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const future = new Date(Date.now()+5*864e5).toISOString();
  await sql`insert into stripe_subscriptions (subscription_id,user_id,customer_id,plan,status,period_end,livemode)
    values ('test','u1','cus_test','glow','active',${future},0)`;
  const saved = process.env.STRIPE_SECRET_KEY;
  try {
    process.env.STRIPE_SECRET_KEY="rk_test_example";
    await refreshUserPlan(sql,"u1");
    assert.equal(await planOf(sql,"u1"),"glow");
    process.env.STRIPE_SECRET_KEY="rk_live_example";
    assert.equal(await sweepLapsedPlans(sql),1);
    assert.equal(await planOf(sql,"u1"),"free");
    await refreshUserPlan(sql,"u1");
    assert.equal(await planOf(sql,"u1"),"free");
  } finally {
    if (saved === undefined) delete process.env.STRIPE_SECRET_KEY;
    else process.env.STRIPE_SECRET_KEY=saved;
  }
});

test("live webhook grants and cancels the real plan even if the account has an old sandbox Glow", async () => {
  const { syncSubscription } = require("../lib/stripe-billing.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const cfg = { ...CFG, livemode:true, secretKey:"rk_live_x" };
  const future = new Date(Date.now()+5*864e5).toISOString();
  await sql`insert into stripe_customers (customer_id,user_id,livemode)
    values ('cus_1','u1',1),('cus_test','u1',0)`;
  await sql`insert into stripe_subscriptions (subscription_id,user_id,customer_id,plan,status,period_end,livemode)
    values ('test','u1','cus_test','glow','active',${future},0)`;
  const make = (status) => subscription({livemode:true,status},{price:{product:"neon_light"}});
  const stripe = fakeStripe({sub:make("active")});
  assert.equal(await syncSubscription(sql,cfg,"sub_1",stripe),true);
  assert.equal(await planOf(sql,"u1"),"light");
  stripe.state.sub=make("past_due");
  assert.equal(await syncSubscription(sql,cfg,"sub_1",stripe),true);
  assert.equal(await planOf(sql,"u1"),"light");
  stripe.state.sub=make("canceled");
  assert.equal(await syncSubscription(sql,cfg,"sub_1",stripe),true);
  assert.equal(await planOf(sql,"u1"),"free");
});

test("a new plan: sold only at the price in Settings, and kept with the day its month starts", async () => {
  const { startCheckout, syncSubscription, currentSubscription } = require("../lib/stripe-billing.ts");
  const { membershipOf } = require("../lib/membership.ts");
  const { planOf } = require("../lib/limits.ts");
  const sql = await freshDb();
  const stripe = fakeStripe();
  await assert.rejects(startCheckout(sql, CFG, USER, { tier: "creator", cents: 599 }, "https://neon.test", stripe), /Nobody was charged/);
  assert.ok(!stripe.calls.some((c) => c.method === "POST"), "nothing was made in Stripe");
  await startCheckout(sql, CFG, USER, { tier: "creator", cents: 499 }, "https://neon.test", stripe);
  assert.equal(stripe.calls.at(-1).body.get("line_items[0][price]"), "price_neon_creator_monthly");

  const anchor = Math.floor(Date.parse("2026-12-31T15:00:00Z") / 1000);
  stripe.state.sub = subscription({ billing_cycle_anchor: anchor }, { price: { product: "neon_creator" } });
  assert.equal(await syncSubscription(sql, CFG, "sub_1", stripe), true);
  assert.deepEqual(await membershipOf(sql, "u1", false), { tier: "creator", since: "2026-12-31T15:00:00.000Z" });
  assert.equal((await currentSubscription(sql, CFG, "u1")).tier, "creator");
  assert.equal(await planOf(sql, "u1"), "glow", "the old plan checks still see someone who pays");

  // A change of plan in Stripe's portal, then the end of it.
  stripe.state.sub = subscription({ billing_cycle_anchor: anchor }, { price: { product: "neon_network" } });
  await syncSubscription(sql, CFG, "sub_1", stripe);
  assert.equal((await membershipOf(sql, "u1", false)).tier, "network");
  stripe.state.sub = subscription({ status: "canceled" }, { price: { product: "neon_network" } });
  await syncSubscription(sql, CFG, "sub_1", stripe);
  assert.deepEqual(await membershipOf(sql, "u1", false), { tier: "listener", since: null });
});

test("a live key that may not look prices up still sells, and a wrong price never reaches the buyer", async () => {
  const { startCheckout } = require("../lib/stripe-billing.ts");
  const { STRIPE_TIERS } = require("../lib/membership-plans.ts");
  const live = { ...CFG, secretKey: "rk_live_x", livemode: true };
  const sql = await freshDb();
  for (const [tier, cents] of [["creator", 499], ["producer", 999]]) {
    const stripe = fakeStripe({ noPrices: true, charges: cents });
    assert.equal(await startCheckout(sql, live, USER, { tier, cents }, "https://neon.test", stripe), "https://checkout.stripe.com/c/1");
    assert.equal(stripe.calls.at(-1).body.get("line_items[0][price]"), STRIPE_TIERS[tier].livePriceId);
  }
  const wrong = fakeStripe({ noPrices: true, charges: 599 });
  await assert.rejects(startCheckout(sql, live, USER, { tier: "creator", cents: 499 }, "https://neon.test", wrong), /Nobody was charged/);
  assert.equal(wrong.calls.at(-1).path, "checkout/sessions/cs_1/expire", "the page is closed again");
  await assert.rejects(startCheckout(sql, CFG, USER, { tier: "creator", cents: 499 }, "https://neon.test", fakeStripe({ noPrices: true })), /Permission denied/, "a sandbox has other prices");
});

test("Creator and Producer checkouts take the founding coupon while it is open", async () => {
  const { startCheckout, foundingOfferNote, FOUNDING_CHECKOUT_NOTE } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const stripe = fakeStripe();
  await startCheckout(sql, CFG, USER, { tier: "creator", cents: 499 }, "https://neon.test", stripe);
  const body = stripe.calls.at(-1).body;
  assert.equal(body.get("discounts[0][coupon]"), "NEON_FOUNDING50");
  assert.equal(body.get("custom_text[submit][message]"), FOUNDING_CHECKOUT_NOTE);
  assert.equal(body.get("allow_promotion_codes"), null);
  assert.equal(body.get("automatic_tax[enabled]"), "true");
  assert.equal(body.get("billing_address_collection"), "required");
  assert.equal(body.get("customer_update[address]"), "auto");
  assert.match(foundingOfferNote({ valid: true, times_redeemed: 3, max_redemptions: 50 }), /47 of 50 founding spots left/);
  assert.equal(foundingOfferNote({ valid: false, times_redeemed: 3, max_redemptions: 50 }), null);
  assert.equal(foundingOfferNote({ valid: true, times_redeemed: 50, max_redemptions: 50 }), null);
});

test("a used-up or invalid founding coupon falls back to the regular price", async () => {
  const { startCheckout } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  for (const coupon of [
    { valid: false, times_redeemed: 2, max_redemptions: 50 },
    { valid: true, times_redeemed: 50, max_redemptions: 50 },
  ]) {
    const stripe = fakeStripe({ coupon, cents: 999 });
    await startCheckout(sql, CFG, USER, { tier: "producer", cents: 999 }, "https://neon.test", stripe);
    const body = stripe.calls.filter((c) => c.method === "POST" && c.path === "checkout/sessions").at(-1).body;
    assert.equal(body.get("discounts[0][coupon]"), null);
    assert.equal(body.get("custom_text[submit][message]"), null);
    assert.equal(body.get("automatic_tax[enabled]"), "true");
  }
});

test("if Stripe refuses the founding coupon at create time, checkout retries without it", async () => {
  const { startCheckout } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const stripe = fakeStripe({ couponRejected: true });
  assert.equal(await startCheckout(sql, CFG, USER, { tier: "creator", cents: 499 }, "https://neon.test", stripe), "https://checkout.stripe.com/c/1");
  const creates = stripe.calls.filter((c) => c.method === "POST" && c.path === "checkout/sessions");
  assert.equal(creates.length, 2);
  assert.equal(creates[0].body.get("discounts[0][coupon]"), "NEON_FOUNDING50");
  assert.equal(creates[1].body.get("discounts[0][coupon]"), null);
});

test("Network, old plans, and a missing test coupon do not keep a founding discount", async () => {
  const { startCheckout } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const network = fakeStripe({ cents: 1999 });
  await startCheckout(sql, CFG, USER, { tier: "network", cents: 1999 }, "https://neon.test", network);
  assert.equal(network.calls.at(-1).body.get("discounts[0][coupon]"), null);
  assert.ok(!network.calls.some((c) => c.path.startsWith("coupons/")));

  const light = fakeStripe();
  await startCheckout(sql, CFG, USER, "light", "https://neon.test", light);
  assert.equal(light.calls.at(-1).body.get("discounts[0][coupon]"), null);

  const missing = fakeStripe({ couponMissing: true, couponRejected: true });
  assert.equal(await startCheckout(sql, CFG, USER, { tier: "creator", cents: 499 }, "https://neon.test", missing), "https://checkout.stripe.com/c/1");
  const creates = missing.calls.filter((c) => c.method === "POST" && c.path === "checkout/sessions");
  assert.equal(creates.at(-1).body.get("discounts[0][coupon]"), null);
});
