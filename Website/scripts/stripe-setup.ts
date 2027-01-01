// Sets up a Stripe account (sandbox or live) to sell the plans in lib/plans.ts:
// the products and prices, the customer portal and the webhook. Then it saves
// the key and the webhook's signing secret on the Cloudflare Worker, without
// printing either. Safe to run again, for example after changing a price.
//
//   cd Website && npm run stripe:setup
//
// It asks for a Stripe key. Make a restricted one (Developers > API keys) with
// Write on: Products, Prices, Customers, Checkout Sessions, Subscriptions,
// Customer portal and Webhook Endpoints, and Read on: Coupons, PaymentIntents, Charges and Disputes. Once a live key is saved, plans are on sale.
import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { PLAN_CAPS, PLAN_NAMES, STRIPE_PLANS, type PaidPlan } from "../lib/plans";
import { CREDIT_PRODUCT_ID } from "../lib/voice-credit-stripe";
import { STRIPE_API_VERSION, StripeApiError, stripeRequest, WEBHOOK_EVENTS } from "../lib/stripe-billing";

const SITE = "https://needlesslyengineeredonlinenetwork.com";
const WEBHOOK_URL = `${SITE}/api/billing/stripe/webhook`;
// Artificial Intelligence as a Service, cloud based, personal use. Checkout
// asks Stripe Tax to calculate tax on every sale; check the code with your accountant.
const TAX_CODE = "txcd_10105001";

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    process.stdout.write(question);
    (rl as unknown as { _writeToOutput: () => void })._writeToOutput = () => {};
    rl.question("", (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

function saveWorkerSecret(name: string, value: string) {
  const res = spawnSync("npx", ["wrangler", "secret", "put", name], { input: value, encoding: "utf8" });
  if (res.status !== 0) throw new Error(`Couldn't save ${name} on Cloudflare: ${(res.stderr || res.stdout).trim()}`);
  console.log(`✓ Saved ${name} on the Worker`);
}

async function main() {
  const key = process.env.STRIPE_SECRET_KEY?.trim() || (await askHidden("Stripe key (hidden): "));
  if (!/^[sr]k_(test|live)_/.test(key)) throw new Error("That doesn't look like a Stripe secret or restricted key.");
  const live = /^[sr]k_live_/.test(key);
  console.log(live ? "Live mode: real payments." : "Sandbox: test payments only.");

  const prices = {} as Record<PaidPlan, string>;
  for (const plan of Object.keys(STRIPE_PLANS) as PaidPlan[]) {
    const { productId, lookupKey, cents } = STRIPE_PLANS[plan];
    const details = {
      name: PLAN_NAMES[plan],
      description: `${PLAN_CAPS[plan].shows} podcasts of your own and ${PLAN_CAPS[plan].episodesPerMonth} new episodes a month.`,
      tax_code: TAX_CODE,
    };
    try {
      await stripeRequest(key, "POST", `products/${productId}`, details);
    } catch (e) {
      if (!(e instanceof StripeApiError && e.code === "resource_missing")) throw e;
      await stripeRequest(key, "POST", "products", { id: productId, ...details });
    }
    const found = await stripeRequest<{ data: { id: string; unit_amount: number; product: string }[] }>(
      key, "GET", "prices", { lookup_keys: { 0: lookupKey }, active: true },
    );
    const same = found.data.find((p) => p.unit_amount === cents && p.product === productId);
    prices[plan] =
      same?.id ??
      (
        await stripeRequest<{ id: string }>(key, "POST", "prices", {
          product: productId,
          currency: "usd",
          unit_amount: cents,
          recurring: { interval: "month" },
          tax_behavior: "exclusive",
          lookup_key: lookupKey,
          transfer_lookup_key: true,
        })
      ).id;
    console.log(`✓ ${PLAN_NAMES[plan]} at $${(cents / 100).toFixed(2)}/mo`);
  }

  // Voice credit: the amount is set by each top-up, so it has no price here.
  const credit = { name: "NEON voice credit", description: "Pays for voices on NEON's keys. Used up as your episodes are read.", tax_code: TAX_CODE };
  try {
    await stripeRequest(key, "POST", `products/${CREDIT_PRODUCT_ID}`, credit);
  } catch (e) {
    if (!(e instanceof StripeApiError && e.code === "resource_missing")) throw e;
    await stripeRequest(key, "POST", "products", { id: CREDIT_PRODUCT_ID, ...credit });
  }
  console.log("✓ Voice credit");

  // Upgrades are charged right away; downgrades and cancelling wait for the
  // end of the month that's already paid.
  const portal = {
    name: "NEON plans",
    metadata: { app: "neon" },
    business_profile: { privacy_policy_url: `${SITE}/privacy`, terms_of_service_url: `${SITE}/terms` },
    features: {
      invoice_history: { enabled: true },
      payment_method_update: { enabled: true },
      customer_update: { enabled: true, allowed_updates: { 0: "address", 1: "name", 2: "tax_id" } },
      subscription_cancel: { enabled: true, mode: "at_period_end" },
      subscription_update: {
        enabled: true,
        default_allowed_updates: { 0: "price" },
        proration_behavior: "always_invoice",
        schedule_at_period_end: { conditions: [{ type: "decreasing_item_amount" }] },
        products: (Object.keys(prices) as PaidPlan[]).map((plan) => ({
          product: STRIPE_PLANS[plan].productId,
          prices: { 0: prices[plan] },
        })),
      },
    },
  };
  const configs = await stripeRequest<{ data: { id: string }[] }>(
    key, "GET", "billing_portal/configurations", { is_default: true, limit: 1 },
  );
  await stripeRequest(key, "POST", `billing_portal/configurations${configs.data[0] ? `/${configs.data[0].id}` : ""}`, portal);
  console.log("✓ Customer portal");

  const hooks = await stripeRequest<{ data: { id: string; url: string }[] }>(key, "GET", "webhook_endpoints", { limit: 100 });
  const existing = hooks.data.find((h) => h.url === WEBHOOK_URL);
  const events = Object.fromEntries(WEBHOOK_EVENTS.map((e, i) => [i, e]));
  if (existing) {
    await stripeRequest(key, "POST", `webhook_endpoints/${existing.id}`, { enabled_events: events });
    console.log("✓ Webhook was already there; its signing secret stays as it is on the Worker");
  } else {
    const hook = await stripeRequest<{ id: string; secret: string }>(key, "POST", "webhook_endpoints", {
      url: WEBHOOK_URL,
      enabled_events: events,
      api_version: STRIPE_API_VERSION,
      description: "NEON plans",
    });
    try {
      saveWorkerSecret("STRIPE_WEBHOOK_SECRET", hook.secret);
    } catch (e) {
      // Stripe shows the signing secret only once, so undo and let a rerun start clean.
      await stripeRequest(key, "DELETE", `webhook_endpoints/${hook.id}`);
      throw e;
    }
  }
  saveWorkerSecret("STRIPE_SECRET_KEY", key);
  console.log(live ? "Done. Plans are on sale at /plans." : "Done. Owners can test buying at /plans.");
}

main().catch((e) => {
  console.error(`✗ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
