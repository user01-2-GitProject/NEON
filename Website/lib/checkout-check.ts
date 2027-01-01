// Does buying a plan work on the live website, up to Stripe's own page?
//
// Asked for by saving { "ask": "creator" | "producer", "userId": "..." } as the
// setting `checkout_check`; worker.ts sees it within a minute. It tries each
// permission the Stripe key needs, then opens a real checkout for that owner
// with the same code the Plans page uses. Nothing is paid: the page is only
// opened. What came out replaces the question, so it runs once.
//
// The permission tries change nothing in Stripe: they only read, or name
// something that doesn't exist. A key without the permission gets 401 or 403;
// any other answer means it was let in.
import { isPaidTier } from "@/lib/membership-plans";
import { getMembershipConfig } from "@/lib/membership";
import { startCheckout, StripeApiError, stripeRequest, type StripeConfig } from "@/lib/stripe-billing";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
type Deps = { fetchFn?: typeof fetch };

export const CHECKOUT_CHECK_SETTING = "checkout_check";
/** The last time Stripe or NEON refused someone a checkout, and why. */
export const CHECKOUT_TROUBLE_SETTING = "checkout_trouble";

export type Trouble = { status: number | null; code: string | null; message: string };

/** Why a call failed, in words that are safe to keep: never any part of a key. */
export function troubleOf(err: unknown): Trouble {
  const message = (err instanceof Error ? err.message : String(err)).replace(/\b(?:[sr]k_|whsec_)\S+/g, "(key)").slice(0, 400);
  return err instanceof StripeApiError ? { status: err.status, code: err.code, message } : { status: null, code: null, message };
}

/** True when Stripe turned the key itself away, so trying again won't help. */
export const keyRefused = (err: unknown) => err instanceof StripeApiError && (err.status === 401 || err.status === 403);

async function save(db: SqlFn, key: string, value: unknown) {
  await db`
    insert into app_settings (key, value, updated_at)
    values (${key}, ${JSON.stringify(value)}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
  `;
}

/** Keeps why a buyer saw "We couldn't open the checkout". Never throws. */
export async function noteCheckoutTrouble(db: SqlFn, plan: string, err: unknown): Promise<void> {
  try {
    await save(db, CHECKOUT_TROUBLE_SETTING, { at: new Date().toISOString(), plan, ...troubleOf(err) });
  } catch {
    // The buyer's answer matters more than the note.
  }
}

const TRIES = [
  ["Prices: read", "GET", "prices", { limit: 1 }],
  ["Customers: write", "POST", "customers/cus_neoncheck", { description: "NEON check" }],
  ["Checkout Sessions: read", "GET", "checkout/sessions", { limit: 1 }],
  ["Checkout Sessions: write", "POST", "checkout/sessions/cs_neoncheck/expire", {}],
  ["Subscriptions: read", "GET", "subscriptions/sub_neoncheck", {}],
  ["Customer portal: write", "POST", "billing_portal/sessions", { customer: "cus_neoncheck" }],
] as const;

/** Which permissions the key has, by the names on Stripe's own key page. */
export async function keyPermissions(cfg: StripeConfig, deps: Deps = {}): Promise<Record<string, "yes" | Trouble>> {
  const out: Record<string, "yes" | Trouble> = {};
  for (const [name, method, path, params] of TRIES) {
    try {
      await stripeRequest(cfg.secretKey, method, path, params, deps);
      out[name] = "yes";
    } catch (err) {
      const letIn = err instanceof StripeApiError && (err.status === 400 || err.status === 404);
      out[name] = letIn ? "yes" : troubleOf(err);
    }
  }
  return out;
}

/** Answers the question saved in `checkout_check`, if there is one. */
export async function runCheckoutCheck(db: SqlFn, cfg: StripeConfig | null, origin: string, deps: Deps = {}): Promise<boolean> {
  const rows = (await db`select value from app_settings where key = ${CHECKOUT_CHECK_SETTING}`) as { value: string | null }[];
  let question: { ask?: unknown; userId?: unknown } | null = null;
  try {
    question = JSON.parse(rows[0]?.value ?? "null");
  } catch {
    return false;
  }
  const ask = question?.ask;
  if (!ask) return false;
  const at = new Date().toISOString();
  // First of all, so a failure half way can't make it run every minute.
  await save(db, CHECKOUT_CHECK_SETTING, { plan: ask, at, result: "started" });
  const done = (result: object) => save(db, CHECKOUT_CHECK_SETTING, { plan: ask, at, ...result });
  if (!cfg) {
    await done({ result: "Stripe isn't set up here" });
    return true;
  }
  const permissions = await keyPermissions(cfg, deps);
  try {
    if (!isPaidTier(ask)) throw new Error("No such plan");
    const owners = (await db`
      select id, email from users where id = ${String(question?.userId ?? "")} and role = 'owner' and owner_approved
    `) as { id: string; email: string }[];
    if (!owners[0]) throw new Error("Only for an owner's account");
    const { cents } = (await getMembershipConfig()).plans[ask];
    const url = await startCheckout(db, cfg, owners[0], { tier: ask, cents }, origin, deps);
    await done({ result: "opened", cents, livemode: cfg.livemode, url, permissions });
  } catch (err) {
    await done({ result: "refused", livemode: cfg.livemode, ...troubleOf(err), permissions });
  }
  return true;
}
