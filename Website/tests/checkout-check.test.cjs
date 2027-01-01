const { test } = require("node:test");
const assert = require("node:assert/strict");

const CFG = { secretKey: "rk_live_x", webhookSecret: "w", livemode: true };
const PRICES = { neon_creator_monthly: 499, neon_producer_monthly: 999 };

async function freshDb(question) {
  const { sql, useDriver } = require("../lib/db.ts");
  const { createSqliteClient } = require("../lib/db-sqlite.ts");
  useDriver(createSqliteClient(":memory:"));
  await sql`insert into users (id, email, role, owner_approved) values ('o1', 'owner@example.com', 'owner', 1), ('u1', 'buyer@example.com', 'member', 0)`;
  if (question) await sql`insert into app_settings (key, value) values ('checkout_check', ${JSON.stringify(question)})`;
  return sql;
}

const answer = async (sql) => JSON.parse((await sql`select value from app_settings where key = 'checkout_check'`)[0].value);

// Stripe with a key that lacks the permissions named in `without`.
function stripe(without = []) {
  const calls = [];
  const fetchFn = async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname.replace("/v1/", "");
    const body = new URLSearchParams(init.body);
    calls.push({ call: `${init.method} ${path}`, body });
    const say = (status, json) => new Response(JSON.stringify(json), { status });
    if (without.includes(path.split("/")[0])) {
      return say(403, { error: { message: "The provided key 'rk_live_*********xyz' does not have the required permissions for this endpoint." } });
    }
    if (path.includes("neoncheck")) return say(404, { error: { code: "resource_missing", message: "No such thing" } });
    if (path === "billing_portal/sessions") return say(400, { error: { code: "resource_missing", message: "No such customer" } });
    if (path === "prices") {
      const key = u.searchParams.get("lookup_keys[0]");
      return say(200, { data: key ? [{ id: `price_${key}`, product: key.replace("_monthly", ""), unit_amount: PRICES[key], currency: "usd" }] : [] });
    }
    if (path === "customers") return say(200, { id: "cus_1" });
    if (path === "checkout/sessions" && init.method === "GET") return say(200, { data: [] });
    if (path === "coupons/NEON_FOUNDING50") return say(404, { error: { code: "resource_missing", message: "No such coupon" } });
    if (path === "checkout/sessions") return say(200, { url: `https://checkout.stripe.com/c/${body.get("line_items[0][price]")}` });
    throw new Error(`unexpected ${init.method} ${path}`);
  };
  return { fetchFn, calls };
}

test("a checkout check opens the plan's page for an owner, once", async () => {
  const { runCheckoutCheck } = require("../lib/checkout-check.ts");
  const { CHECKOUT_CHECK_DUE_SQL } = require("../lib/checkout-check-due.ts");
  for (const [plan, cents] of [["creator", 499], ["producer", 999]]) {
    const sql = await freshDb({ ask: plan, userId: "o1" });
    assert.equal((await sql.query(CHECKOUT_CHECK_DUE_SQL)).length, 1);
    const s = stripe();
    assert.equal(await runCheckoutCheck(sql, CFG, "https://neon.test", s), true);
    const out = await answer(sql);
    assert.equal(out.result, "opened", JSON.stringify(out));
    assert.equal(out.cents, cents);
    assert.equal(out.url, `https://checkout.stripe.com/c/price_neon_${plan}_monthly`);
    assert.ok(Object.values(out.permissions).every((p) => p === "yes"));
    assert.equal((await sql.query(CHECKOUT_CHECK_DUE_SQL)).length, 0, "it doesn't run again by itself");
    const before = s.calls.length;
    assert.equal(await runCheckoutCheck(sql, CFG, "https://neon.test", s), false);
    assert.equal(s.calls.length, before);
  }
});

test("a key without a permission is named, and no part of a key is kept", async () => {
  const { runCheckoutCheck } = require("../lib/checkout-check.ts");
  const sql = await freshDb({ ask: "creator", userId: "o1" });
  await runCheckoutCheck(sql, CFG, "https://neon.test", stripe(["customers"]));
  const out = await answer(sql);
  assert.equal(out.result, "refused");
  assert.equal(out.status, 403);
  assert.deepEqual(Object.keys(out.permissions).filter((k) => out.permissions[k] !== "yes"), ["Customers: write"]);
  assert.doesNotMatch(JSON.stringify(out), /rk_live/);
});

test("the check is for owners' accounts only and never breaks on a missing set-up", async () => {
  const { runCheckoutCheck } = require("../lib/checkout-check.ts");
  const sql = await freshDb({ ask: "creator", userId: "u1" });
  const s = stripe();
  await runCheckoutCheck(sql, CFG, "https://neon.test", s);
  assert.match((await answer(sql)).message, /owner/);
  assert.ok(!s.calls.some((c) => c.call === "POST customers" || c.call === "POST checkout/sessions"));
  const other = await freshDb({ ask: "creator", userId: "o1" });
  assert.equal(await runCheckoutCheck(other, null, "https://neon.test"), true);
  assert.match((await answer(other)).result, /isn't set up/);
  assert.equal(await runCheckoutCheck(await freshDb(), CFG, "https://neon.test"), false);
});

test("why a buyer was refused is kept, without the key", async () => {
  const { noteCheckoutTrouble, keyRefused } = require("../lib/checkout-check.ts");
  const { StripeApiError } = require("../lib/stripe-billing.ts");
  const sql = await freshDb();
  const err = new StripeApiError("Invalid API Key provided: rk_live_****abcd", 401, null);
  assert.equal(keyRefused(err), true);
  assert.equal(keyRefused(new StripeApiError("down", 500, null)), false);
  await noteCheckoutTrouble(sql, "creator", err);
  const [row] = await sql`select value from app_settings where key = 'checkout_trouble'`;
  const kept = JSON.parse(row.value);
  assert.equal(kept.status, 401);
  assert.equal(kept.message, "Invalid API Key provided: (key)");
});

test("the every-minute job looks for a checkout check", () => {
  const worker = require("node:fs").readFileSync("worker.ts", "utf8");
  assert.match(worker, /prepare\(CHECKOUT_CHECK_DUE_SQL\)/);
});
