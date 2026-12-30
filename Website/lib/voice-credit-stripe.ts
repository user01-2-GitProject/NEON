// Buying voice credit (lib/voice-credit.ts): one payment at a time on Stripe's
// own checkout page. Nothing is ever charged by itself, and no card is kept
// here. As with plans, an event from Stripe is only a hint: the payment is
// always read back from Stripe, and each one counts once.
import { ensureCustomer, stripeRequest, type StripeConfig } from "@/lib/stripe-billing";
import { creditMonth, MICROS_PER_CENT } from "@/lib/voice-credit";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
type Deps = { fetchFn?: typeof fetch };

/** The product in Stripe that top-ups are sold under (scripts/stripe-setup.ts). */
export const CREDIT_PRODUCT_ID = "neon_voice_credit";

/** Starts a top-up. Returns the address of Stripe's checkout page. */
export async function startTopUp(db: SqlFn, cfg: StripeConfig, user: { id: string; email: string }, cents: number, origin: string, deps: Deps = {}): Promise<string> {
  const customer = await ensureCustomer(db, cfg, user, deps);
  const session = await stripeRequest<{ url: string | null }>(cfg.secretKey, "POST", "checkout/sessions", {
    mode: "payment",
    customer,
    client_reference_id: user.id,
    line_items: [{ quantity: 1, price_data: { currency: "usd", product: CREDIT_PRODUCT_ID, unit_amount: cents, tax_behavior: "exclusive" } }],
    metadata: { neon_voice_credit: cents },
    success_url: `${origin}/voices?credit=1`,
    cancel_url: `${origin}/voices`,
    integration_identifier: "hosted_web_0001",
    origin_context: "web",
    ...(cfg.tax ? { automatic_tax: { enabled: true }, customer_update: { address: "auto" } } : {}),
  }, deps);
  if (!session.url) throw new Error("Stripe returned no checkout address");
  return session.url;
}

export type CreditEvent = { session: string } | { payment: string };

/** The part of an event that may be about voice credit, or null. */
export function creditInEvent(event: unknown): CreditEvent | null {
  const e = event as { type?: unknown; data?: { object?: { id?: unknown; mode?: unknown; payment_intent?: unknown } } } | null;
  const type = String(e?.type);
  const { id, mode, payment_intent: payment } = e?.data?.object ?? {};
  if (type === "checkout.session.completed" || type === "checkout.session.async_payment_succeeded") {
    return mode === "payment" && typeof id === "string" ? { session: id } : null;
  }
  return (type === "charge.refunded" || type.startsWith("charge.dispute.")) && typeof payment === "string" ? { payment } : null;
}

type Session = {
  id: string; mode: string; livemode: boolean; payment_status: string; currency: string | null;
  amount_subtotal: number | null; customer: string | null; payment_intent: string | null; metadata: Record<string, string> | null;
};
type Payment = { livemode: boolean; latest_charge: { amount: number; amount_refunded: number; disputed: boolean } | null };

/** Brings the credit in line with what Stripe says about one payment. */
export async function syncCredit(db: SqlFn, cfg: StripeConfig, event: CreditEvent, deps: Deps = {}): Promise<void> {
  if ("payment" in event) return takeBack(db, cfg, event.payment, deps);
  const session = await stripeRequest<Session>(cfg.secretKey, "GET", `checkout/sessions/${encodeURIComponent(event.session)}`, {}, deps);
  const cents = session.amount_subtotal ?? 0;
  const { payment_intent: payment } = session;
  if (
    session.livemode !== cfg.livemode || session.mode !== "payment" || session.payment_status !== "paid" || session.currency !== "usd" ||
    !payment || cents <= 0 || session.metadata?.neon_voice_credit !== String(cents)
  ) return;
  // Who paid is who NEON made that customer for, not what the session says.
  await db`
    insert into voice_credit (id, user_id, kind, micros, payment, livemode, month)
    select ${`topup:${payment}`}, user_id, 'topup', ${cents * MICROS_PER_CENT}, ${payment}, ${cfg.livemode}, ${creditMonth()}
    from stripe_customers where customer_id = ${session.customer} and livemode = ${cfg.livemode}
    on conflict do nothing
  `;
  const [added] = (await db`select 1 as yes from voice_credit where payment = ${payment} and kind = 'topup'`) as { yes: number }[];
  // Someone paid and nobody got it. Stripe tries again, and NEON hears of it.
  if (!added) throw new Error(`Voice credit was paid for by a customer NEON doesn't know (${payment})`);
  // Stripe's events come in any order: it may have been refunded already.
  await takeBack(db, cfg, payment, deps);
}

/** Takes back the part of a top-up that was refunded, or all of it while the
 * payment is disputed. A dispute NEON wins gives it back. The balance may end
 * below zero; then nothing can be spent until it is topped up. */
async function takeBack(db: SqlFn, cfg: StripeConfig, payment: string, deps: Deps): Promise<void> {
  const [topUp] = (await db`select livemode from voice_credit where payment = ${payment} and kind = 'topup'`) as { livemode: unknown }[];
  if (!topUp || Boolean(Number(topUp.livemode)) !== cfg.livemode) return;
  const get = <T>(path: string, params: Parameters<typeof stripeRequest>[3]) => stripeRequest<T>(cfg.secretKey, "GET", path, params, deps);
  const { livemode, latest_charge: charge } = await get<Payment>(`payment_intents/${encodeURIComponent(payment)}`, { expand: { 0: "latest_charge" } });
  if (livemode !== cfg.livemode || !charge) return;
  const disputes = charge.disputed ? (await get<{ data: { status: string }[] }>("disputes", { payment_intent: payment })).data : [];
  // "warning_…": the bank only asked a question, no money has moved.
  const lost = disputes.some((d) => d.status !== "won" && !d.status.startsWith("warning_"));
  const share = lost ? 1 : charge.amount > 0 ? charge.amount_refunded / charge.amount : 0;
  const restore = !lost && disputes.some((d) => d.status === "won");
  // Said again later or twice at once, it changes nothing: the row is the
  // difference between what should be gone and what is.
  await db`
    insert into voice_credit (id, user_id, kind, micros, payment, livemode, month)
    select ${crypto.randomUUID()}, t.user_id, 'refund', t.gone - t.due, t.payment, t.livemode, ${creditMonth()}
    from (
      select user_id, payment, livemode, cast(round(micros * ${share}) as integer) as due,
        -(select coalesce(sum(r.micros), 0) from voice_credit r where r.payment = c.payment and r.kind = 'refund') as gone
      from voice_credit c where c.payment = ${payment} and c.kind = 'topup'
    ) t
    where t.due > t.gone or (${restore} and t.due < t.gone)
  `;
}
