// NEON Light and NEON Glow on the website, paid through Stripe.
//
// Buying happens on Stripe's own checkout page and everything after that
// (new card, switch plan, cancel, invoices) on Stripe's customer portal, so
// card details never touch NEON. Stripe tells us what changed at POST
// /api/billing/stripe/webhook. The event is only a hint: we always read the
// subscription back from Stripe and store that, so repeated or late events
// can't leave a stale plan behind.
//
// Off until STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET are set as Worker
// secrets (scripts/stripe-setup.ts does it). With a sandbox key only owners can
// buy, because anyone can pay with Stripe's public test cards.
//
// Plain fetch instead of the Stripe SDK: the Worker is close to Cloudflare's
// startup limit and we only make a handful of calls.
import { refreshUserPlan } from "@/lib/entitlements";
import { bytesToHex } from "@/lib/hex";
import { isPaidTier, PAID_TIERS, STRIPE_TIERS, type PaidTier } from "@/lib/membership-plans";
import { STRIPE_PLANS, type PaidPlan } from "@/lib/plans";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
type FetchFn = typeof fetch;
type Env = Record<string, string | undefined>;
type Deps = { fetchFn?: FetchFn };

export const STRIPE_API_VERSION = "2026-12-16.endive";
/** Everything that can change a plan or voice credit. Renewals and failed payments arrive as subscription.updated. */
export const WEBHOOK_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  // Voice credit that is refunded or disputed (lib/voice-credit-stripe.ts).
  "charge.refunded",
  "charge.dispute.created",
  "charge.dispute.updated",
  "charge.dispute.closed",
] as const;

export type StripeConfig = { secretKey: string; webhookSecret: string; livemode: boolean };

/** Stripe Tax on every Checkout Session. Customers are created with an email
 * and no address, so Checkout collects a billing address and saves it. */
export const CHECKOUT_AUTOMATIC_TAX = {
  automatic_tax: { enabled: true },
  billing_address_collection: "required",
  customer_update: { address: "auto" },
} as const;

/** Live coupon James created for the founding offer. Test mode uses the same
 * id if an equivalent test coupon exists; otherwise checkout stays at full price. */
export const FOUNDING_COUPON_ID = "NEON_FOUNDING50";
const FOUNDING_TIERS = new Set<PaidTier>(["creator", "producer"]);
const FOUNDING_CAP = 50;

/** Shown on Stripe's checkout page while the founding discount is applied. */
export const FOUNDING_CHECKOUT_NOTE =
  "Founding offer: 50% off for your first 3 months. After that, you pay the regular monthly price.";

type FoundingCoupon = {
  id?: string;
  valid?: boolean;
  times_redeemed?: number;
  max_redemptions?: number | null;
  applies_to?: { products?: string[] } | null;
};

/** True while Stripe still says the coupon can be redeemed. */
export function foundingCouponOpen(coupon: FoundingCoupon | null | undefined): boolean {
  if (!coupon || coupon.valid === false) return false;
  const used = coupon.times_redeemed ?? 0;
  const cap = coupon.max_redemptions ?? FOUNDING_CAP;
  return used < cap;
}

function couponCovers(coupon: FoundingCoupon, productId: string): boolean {
  const products = coupon.applies_to?.products;
  return !products?.length || products.includes(productId);
}

function couponRejected(err: unknown): boolean {
  return err instanceof StripeApiError && (err.status === 400 || err.status === 404)
    && /coupon|discount|promotion|redeem/i.test(err.message);
}

/** Reads the founding coupon. Null when it is missing or the key may not look. */
export async function readFoundingCoupon(cfg: StripeConfig, deps: Deps = {}): Promise<FoundingCoupon | null> {
  try {
    return await stripeRequest<FoundingCoupon>(
      cfg.secretKey, "GET", `coupons/${FOUNDING_COUPON_ID}`, { expand: { 0: "applies_to" } }, deps,
    );
  } catch {
    return null;
  }
}

/** Plans-page note. Spots left only when Stripe returned the live counts. */
export function foundingOfferNote(
  coupon: FoundingCoupon | null | undefined,
  prices: { creator: string; producer: string } = { creator: "$4.99", producer: "$9.99" },
): string | null {
  if (!foundingCouponOpen(coupon) || !coupon) return null;
  const offer = `Founding offer: Get 50% off Creator (${prices.creator}/month) or Producer (${prices.producer}/month) for your first 3 months. After that, you pay the regular price.`;
  if (typeof coupon.max_redemptions === "number" && typeof coupon.times_redeemed === "number") {
    const left = Math.max(0, coupon.max_redemptions - coupon.times_redeemed);
    return `${offer} ${left} of ${coupon.max_redemptions} founding spots left.`;
  }
  return `${offer} First 50 founding members.`;
}

async function foundingForCheckout(
  cfg: StripeConfig,
  plan: PaidPlan | { tier: PaidTier; cents: number },
  deps: Deps,
): Promise<boolean> {
  if (typeof plan === "string" || !FOUNDING_TIERS.has(plan.tier)) return false;
  const coupon = await readFoundingCoupon(cfg, deps);
  // A missing read is not proof the offer is gone: try to apply it, and fall
  // back if Stripe refuses. A live read that says used up or invalid skips it.
  if (!coupon) return true;
  return foundingCouponOpen(coupon) && couponCovers(coupon, STRIPE_TIERS[plan.tier].productId);
}

/** Stripe settings from Worker secrets, or null when Stripe isn't set up here. */
export function stripeConfig(env: Env = process.env): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();
  const webhookSecret = env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secretKey || !webhookSecret) return null;
  return { secretKey, webhookSecret, livemode: /^[sr]k_live_/.test(secretKey) };
}

/** Whether this user can buy: Stripe is live, or it's a sandbox and they're an owner. */
export function canBuy(cfg: StripeConfig | null, isOwner: boolean): cfg is StripeConfig {
  return cfg !== null && (cfg.livemode || isOwner);
}

export class StripeApiError extends Error {
  constructor(message: string, readonly status: number, readonly code: string | null) {
    super(message);
  }
}

/** A refusal the user should see. */
export class PurchaseError extends Error {}

type Params = { [key: string]: string | number | boolean | Params | Params[] | undefined };

/** Stripe's form encoding: nested keys as a[b][0][c]=v. */
export function encodeParams(params: Params): URLSearchParams {
  const out = new URLSearchParams();
  const add = (key: string, value: Params[string]) => {
    if (value === undefined) return;
    if (Array.isArray(value)) value.forEach((v, i) => add(`${key}[${i}]`, v));
    else if (typeof value === "object") for (const [k, v] of Object.entries(value)) add(`${key}[${k}]`, v);
    else out.append(key, String(value));
  };
  for (const [k, v] of Object.entries(params)) add(k, v);
  return out;
}

export async function stripeRequest<T>(
  secretKey: string,
  method: "GET" | "POST" | "DELETE",
  path: string,
  params: Params = {},
  opts: { fetchFn?: FetchFn; idempotencyKey?: string } = {},
): Promise<T> {
  const body = encodeParams(params).toString();
  const query = method !== "POST" && body ? `?${body}` : "";
  const res = await (opts.fetchFn ?? fetch)(`https://api.stripe.com/v1/${path}${query}`, {
    method,
    headers: {
      authorization: `Bearer ${secretKey}`,
      "stripe-version": STRIPE_API_VERSION,
      ...(method === "POST" ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      ...(opts.idempotencyKey ? { "idempotency-key": opts.idempotencyKey } : {}),
    },
    ...(method === "POST" ? { body } : {}),
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: { message?: string; code?: string } }) | null;
  if (!res.ok || !json) {
    throw new StripeApiError(json?.error?.message ?? `Stripe answered ${res.status}`, res.status, json?.error?.code ?? null);
  }
  return json;
}

async function customerId(db: SqlFn, cfg: StripeConfig, userId: string): Promise<string | null> {
  const rows = (await db`
    select customer_id from stripe_customers where user_id = ${userId} and livemode = ${cfg.livemode} limit 1
  `) as { customer_id: string }[];
  return rows[0]?.customer_id ?? null;
}

export async function ensureCustomer(db: SqlFn, cfg: StripeConfig, user: { id: string; email: string }, deps: Deps): Promise<string> {
  const known = await customerId(db, cfg, user.id);
  if (known) return known;
  const customer = await stripeRequest<{ id: string }>(
    cfg.secretKey,
    "POST",
    "customers",
    { email: user.email, metadata: { neon_user_id: user.id } },
    { ...deps, idempotencyKey: `neon-customer-${user.id}` },
  );
  await db`
    insert into stripe_customers (customer_id, user_id, livemode) values (${customer.id}, ${user.id}, ${cfg.livemode})
    on conflict do nothing
  `;
  // Two clicks at once: both use whichever customer was saved.
  return (await customerId(db, cfg, user.id)) ?? customer.id;
}

export type StripeStatus = { plan: PaidPlan; tier: PaidTier | null; status: string; periodEnd: string | null; endsAt: string | null };

/** The user's running Stripe subscription, if any. Anything not finished counts, so nobody buys twice. */
export async function currentSubscription(db: SqlFn, cfg: StripeConfig, userId: string): Promise<StripeStatus | null> {
  const rows = (await db`
    select plan, tier, status, period_end, ends_at from stripe_subscriptions
    where user_id = ${userId} and livemode = ${cfg.livemode}
      and status not in ('canceled', 'incomplete', 'incomplete_expired')
    order by plan limit 1
  `) as { plan: PaidPlan; tier: PaidTier | null; status: string; period_end: string | null; ends_at: string | null }[];
  const row = rows[0];
  return row ? { plan: row.plan, tier: row.tier ?? null, status: row.status, periodEnd: row.period_end, endsAt: row.ends_at } : null;
}

const wrongPrice = (lookupKey: string, cents: number) =>
  new Error(`Stripe's price for ${lookupKey} isn't the one in Settings (${cents} cents). Nobody was charged.`);

/** The Stripe price of a plan. `checked` is false when the key may not look
 * prices up, so what it charges is still to be seen on the checkout itself. */
async function priceFor(cfg: StripeConfig, plan: PaidPlan | { tier: PaidTier; cents: number }, deps: Deps): Promise<{ id: string; checked: boolean }> {
  const { lookupKey, productId } = typeof plan === "string" ? STRIPE_PLANS[plan] : STRIPE_TIERS[plan.tier];
  let prices: { data: { id: string; product: string; unit_amount?: number | null; currency?: string }[] };
  try {
    prices = await stripeRequest(cfg.secretKey, "GET", "prices", { lookup_keys: { 0: lookupKey }, active: true }, deps);
  } catch (e) {
    // The live key was made without "Prices: Read". It may still sell a price it is given.
    if (e instanceof StripeApiError && e.status === 403 && cfg.livemode && typeof plan !== "string") {
      return { id: STRIPE_TIERS[plan.tier].livePriceId, checked: false };
    }
    throw e;
  }
  const price = prices.data.find((p) => p.product === productId);
  if (!price) throw new Error(`Stripe has no active price ${lookupKey}. Run scripts/stripe-setup.ts.`);
  if (typeof plan !== "string" && (price.unit_amount !== plan.cents || price.currency !== "usd")) throw wrongPrice(lookupKey, plan.cents);
  return { id: price.id, checked: true };
}

/** Starts a purchase. Returns the address of Stripe's checkout page. A
 * membership names the price people were shown; if Stripe's is different,
 * nobody is charged. */
export async function startCheckout(
  db: SqlFn,
  cfg: StripeConfig,
  user: { id: string; email: string },
  plan: PaidPlan | { tier: PaidTier; cents: number },
  origin: string,
  deps: Deps = {},
): Promise<string> {
  if (await currentSubscription(db, cfg, user.id)) {
    throw new PurchaseError("You already have a plan. Use Manage plan to switch or cancel it.");
  }
  const price = await priceFor(cfg, plan, deps);

  const customer = await ensureCustomer(db, cfg, user, deps);
  // A checkout left open in another tab could be paid as well: close it first.
  const open = await stripeRequest<{ data: { id: string }[] }>(
    cfg.secretKey, "GET", "checkout/sessions", { customer, status: "open", limit: 10 }, deps,
  );
  for (const old of open.data) {
    await stripeRequest(cfg.secretKey, "POST", `checkout/sessions/${old.id}/expire`, {}, deps);
  }
  const founding = await foundingForCheckout(cfg, plan, deps);
  const sessionBody = (withFounding: boolean) => ({
    mode: "subscription" as const,
    customer,
    client_reference_id: user.id,
    line_items: [{ price: price.id, quantity: 1 }],
    success_url: `${origin}/plans?done=1`,
    cancel_url: `${origin}/plans`,
    integration_identifier: "hosted_web_0001",
    origin_context: "web",
    ...CHECKOUT_AUTOMATIC_TAX,
    ...(withFounding ? {
      discounts: [{ coupon: FOUNDING_COUPON_ID }],
      custom_text: { submit: { message: FOUNDING_CHECKOUT_NOTE } },
    } : {}),
  });
  let session: { id: string; url: string | null; amount_subtotal?: number | null; currency?: string | null };
  try {
    session = await stripeRequest(cfg.secretKey, "POST", "checkout/sessions", sessionBody(founding), deps);
  } catch (e) {
    // Used up between the read and the create, or the key cannot attach it:
    // sell at the regular price rather than refuse the buyer.
    if (!founding || !couponRejected(e)) throw e;
    session = await stripeRequest(cfg.secretKey, "POST", "checkout/sessions", sessionBody(false), deps);
  }
  // The price couldn't be looked up beforehand: see what this page would
  // charge, and close it before anyone gets its address if that's wrong.
  if (!price.checked && typeof plan !== "string" && (session.amount_subtotal !== plan.cents || session.currency !== "usd")) {
    await stripeRequest(cfg.secretKey, "POST", `checkout/sessions/${session.id}/expire`, {}, deps);
    throw wrongPrice(STRIPE_TIERS[plan.tier].lookupKey, plan.cents);
  }
  if (!session.url) throw new Error("Stripe returned no checkout address");
  return session.url;
}

/** Stripe's page for changing card, switching plan, cancelling and invoices. Null if they never bought. */
export async function openPortal(db: SqlFn, cfg: StripeConfig, userId: string, origin: string, deps: Deps = {}, opts: { cancel?: boolean; from?: "settings" } = {}): Promise<string | null> {
  const customer = await customerId(db, cfg, userId);
  if (!customer) return null;
  const back = opts.from === "settings" ? `${origin}/settings#billing` : `${origin}/plans`;
  // Straight to "Cancel plan", for a plan that isn't cancelled already.
  const [sub] = opts.cancel ? ((await db`
    select subscription_id from stripe_subscriptions
    where user_id = ${userId} and livemode = ${cfg.livemode} and ends_at is null
      and status not in ('canceled', 'incomplete', 'incomplete_expired')
    order by plan limit 1
  `) as { subscription_id: string }[]) : [];
  const session = await stripeRequest<{ url: string }>(
    cfg.secretKey, "POST", "billing_portal/sessions", {
      customer,
      return_url: back,
      ...(sub ? { flow_data: {
        type: "subscription_cancel",
        subscription_cancel: { subscription: sub.subscription_id },
        after_completion: { type: "redirect", redirect: { return_url: back } },
      } } : {}),
    }, deps,
  );
  return session.url;
}

/** Whether they ever bought on the website, so there are receipts to show. */
export async function hasCustomer(db: SqlFn, cfg: StripeConfig | null, userId: string): Promise<boolean> {
  return cfg !== null && (await customerId(db, cfg, userId)) !== null;
}

/** Receipts go to the address on the Stripe customer: keep it the account's. */
export async function updateCustomerEmail(db: SqlFn, cfg: StripeConfig | null, userId: string, email: string, deps: Deps = {}): Promise<void> {
  const customer = cfg && (await customerId(db, cfg, userId));
  if (cfg && customer) await stripeRequest(cfg.secretKey, "POST", `customers/${customer}`, { email }, deps);
}

type StripeSubscription = {
  id: string;
  customer: string;
  status: string;
  livemode: boolean;
  cancel_at: number | null;
  billing_cycle_anchor?: number | null;
  items: { data: { current_period_end: number; price: { product: string } }[] };
};

const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);

/** Reads a subscription from Stripe, stores it and updates the user's plan. False when it isn't ours. */
export async function syncSubscription(db: SqlFn, cfg: StripeConfig, subscriptionId: string, deps: Deps = {}): Promise<boolean> {
  const sub = await stripeRequest<StripeSubscription>(
    cfg.secretKey, "GET", `subscriptions/${encodeURIComponent(subscriptionId)}`, {}, deps,
  );
  // A provider response or customer mapping from the other mode can never
  // affect these entitlements. Stripe itself normally separates the two.
  if (sub.livemode !== cfg.livemode) return false;
  const item = sub.items.data[0];
  const tier = PAID_TIERS.find((t) => STRIPE_TIERS[t].productId === item?.price.product) ?? null;
  // A new membership is kept as Glow in the old column (db/d1/0026), so Live
  // chat and everything else that asks "do they pay?" goes on working.
  const plan = isPaidTier(tier) ? "glow" : (Object.keys(STRIPE_PLANS) as PaidPlan[]).find((p) => STRIPE_PLANS[p].productId === item?.price.product);
  const owners = (await db`select user_id from stripe_customers where customer_id = ${sub.customer} and livemode = ${cfg.livemode} limit 1`) as { user_id: string }[];
  const userId = owners[0]?.user_id;
  if (!plan || !userId) return false;

  // Two webhooks handled at once can finish out of order. A subscription never
  // goes back to incomplete and never leaves canceled, so those writes lose.
  await db`
    insert into stripe_subscriptions (subscription_id, user_id, customer_id, plan, tier, anchor_at, status, period_end, ends_at, livemode)
    values (${sub.id}, ${userId}, ${sub.customer}, ${plan}, ${tier}, ${iso(sub.billing_cycle_anchor)}, ${sub.status}, ${iso(item.current_period_end)}, ${iso(sub.cancel_at)}, ${sub.livemode})
    on conflict (subscription_id) do update set
      plan = excluded.plan, tier = excluded.tier, anchor_at = coalesce(excluded.anchor_at, stripe_subscriptions.anchor_at), status = excluded.status, period_end = excluded.period_end, ends_at = excluded.ends_at,
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where stripe_subscriptions.livemode = excluded.livemode
      and stripe_subscriptions.status <> 'canceled' and excluded.status <> 'incomplete'
  `;
  await refreshUserPlan(db, userId, cfg.livemode);
  return true;
}

const SIGNATURE_TOLERANCE_SECONDS = 300;

/** Checks Stripe's signature over the raw body (https://docs.stripe.com/webhooks#verify-manually). */
export async function verifySignature(raw: string, header: string | null, secret: string, now: number = Date.now()): Promise<boolean> {
  const parts = (header ?? "").split(",").map((p) => p.trim().split("=", 2));
  const t = parts.find(([k]) => k === "t")?.[1];
  if (!t || !/^\d+$/.test(t) || Math.abs(now / 1000 - Number(t)) > SIGNATURE_TOLERANCE_SECONDS) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = bytesToHex(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${raw}`))));
  return parts.some(([k, v]) => {
    if (k !== "v1" || !v || v.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < v.length; i++) diff |= v.charCodeAt(i) ^ expected.charCodeAt(i);
    return diff === 0;
  });
}

/** The subscription an event is about, or null when it doesn't concern a plan. */
export function subscriptionInEvent(event: unknown): string | null {
  const e = event as { type?: unknown; data?: { object?: { id?: unknown; subscription?: unknown } } } | null;
  if (!(WEBHOOK_EVENTS as readonly unknown[]).includes(e?.type)) return null;
  const type = String(e?.type);
  if (type.startsWith("charge.")) return null;
  const id = type.startsWith("customer.subscription.") ? e?.data?.object?.id : e?.data?.object?.subscription;
  return typeof id === "string" ? id : null;
}

/**
 * Before an account is deleted: deleting the Stripe customer cancels their
 * subscription at once and closes any open checkout, so nobody is charged for
 * an account that's gone. Throws if Stripe can't confirm it.
 */
export async function deleteStripeCustomer(db: SqlFn, cfg: StripeConfig | null, userId: string, deps: Deps = {}): Promise<void> {
  const rows = (await db`select customer_id, livemode from stripe_customers where user_id = ${userId}`) as { customer_id: string; livemode: unknown }[];
  for (const row of rows) {
    const live = Boolean(Number(row.livemode));
    // A leftover sandbox customer can't be charged and the live key can't see it.
    if (!live && cfg?.livemode !== false) continue;
    if (cfg?.livemode !== live) throw new Error("Stripe isn't set up here, so the subscription can't be cancelled");
    try {
      await stripeRequest(cfg.secretKey, "DELETE", `customers/${row.customer_id}`, {}, deps);
    } catch (e) {
      if (!(e instanceof StripeApiError && e.code === "resource_missing")) throw e;
    }
  }
}
