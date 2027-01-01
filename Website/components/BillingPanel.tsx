import Link from "next/link";
import PlanButton from "@/components/PlanButton";
import { sql } from "@/lib/db";
import { currentSubscription, hasCustomer, stripeConfig } from "@/lib/stripe-billing";

/** Your plan, your receipts, and cancelling without writing to anyone. */
export default async function BillingPanel({ userId, planName, timezone }: { userId: string; planName: string; timezone: string | null }) {
  const cfg = stripeConfig();
  const [sub, bought, play] = await Promise.all([
    cfg ? currentSubscription(sql, cfg, userId) : null,
    hasCustomer(sql, cfg, userId),
    sql`select 1 from play_subscriptions where user_id = ${userId} and state <> 'SUPERSEDED' and expires_at > ${new Date().toISOString()} limit 1`,
  ]);
  const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { dateStyle: "long", timeZone: timezone ?? "UTC" });

  return (
    <section className="panel">
      <h3>Your plan</h3>
      <p>
        <strong>{planName}</strong>
        {sub?.endsAt ? ` · cancelled, stays on until ${day(sub.endsAt)}` : sub?.periodEnd ? ` · renews ${day(sub.periodEnd)}` : null}
      </p>
      {sub?.status === "past_due" || sub?.status === "unpaid" ? <p className="error" role="alert">Your last payment didn&apos;t go through. Update your card to keep your plan.</p> : null}
      <div className="settings-actions">
        <Link href="/plans" className="btn secondary">See all plans</Link>
        {sub ? <PlanButton className="secondary" manage={{ from: "settings" }}>Change plan or card</PlanButton> : null}
      </div>

      <h3 className="settings-split">Receipts</h3>
      {bought ? (
        <>
          <p className="muted">Every receipt, to read or download, on Stripe&apos;s page.</p>
          <PlanButton className="secondary" manage={{ from: "settings" }}>See my receipts</PlanButton>
        </>
      ) : (
        <p className="muted">None yet. They show up here after your first payment on the website.</p>
      )}

      {sub && !sub.endsAt ? (
        <>
          <h3 className="settings-split">Cancel</h3>
          <p className="muted">You do it yourself on the next page, no email needed. You keep the plan until the end of the time you paid for.</p>
          <PlanButton className="secondary" manage={{ cancel: true, from: "settings" }}>Cancel my plan</PlanButton>
        </>
      ) : null}
      {play.length ? (
        <>
          <h3 className="settings-split">Bought in the Android app</h3>
          <p className="muted">Google Play handles that plan: its receipts and cancelling are there.</p>
          <a className="btn secondary" href="https://play.google.com/store/account/subscriptions" target="_blank" rel="noopener noreferrer">Open Google Play</a>
        </>
      ) : null}
    </section>
  );
}
