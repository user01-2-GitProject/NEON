// The Plans page once the memberships are on. The same four plans as the home page.
import Link from "next/link";
import PlanButton from "@/components/PlanButton";
import { isPaidTier, TIERS, type Tier } from "@/lib/membership-plans";
import { planLines, type PlansView } from "@/lib/plan-words";
import type { StripeStatus } from "@/lib/stripe-billing";

import "../studio-home.css";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export default function MembershipPlans({ view, tier, sub, canBuy, done }: {
  view: PlansView;
  /** Null: not signed in. */
  tier: Tier | null;
  sub: StripeStatus | null;
  /** Stripe is set up and this person may buy. */
  canBuy: boolean;
  done: boolean;
}) {
  const nameOf = (id: string | null | undefined) => view.plans.find((p) => p.id === id)?.name ?? "Your plan";
  const mine = tier ?? "listener";
  const paid = isPaidTier(tier);
  return (
    <main className="container" style={{ maxWidth: 1100 }}>
      <h1>Plans</h1>
      <p>Every plan makes episodes with free AI and free voices, one a day. Premium episodes are written by NEON&apos;s better writer and don&apos;t wait in line.</p>
      {done ? (
        <p className="panel" role="status">
          {paid ? `You're all set. ${nameOf(tier)} is on.` : "Thanks! Your payment went through Stripe and your plan is switching on. Refresh this page in a moment."}
        </p>
      ) : null}
      {sub?.status === "past_due" || sub?.status === "unpaid" ? (
        <p className="panel error" role="alert">Your last payment didn&apos;t go through. Update your card to keep {nameOf(sub.tier)}.</p>
      ) : null}

      <section className="studio-plans" aria-label="The four plans"><div className="studio-shelf">
      <div className="studio-tiers">
        {view.plans.map((p) => (
          <article key={p.id} aria-label={p.name}>
            <h3>{p.name}</h3>
            <strong>{p.price_label}{p.price_cents ? <small> / month</small> : null}</strong>
            <ul>{planLines(view, p).map((line) => <li key={line}>{line}</li>)}</ul>
            {tier === p.id ? (
              <p><b>Your plan</b></p>
            ) : !isPaidTier(p.id) || sub || TIERS.indexOf(p.id) < TIERS.indexOf(mine) ? null : !view.on_sale || !canBuy ? (
              <p>Coming soon</p>
            ) : tier === null ? (
              <Link href="/signup?next=/plans" className="btn">Get {p.name}</Link>
            ) : (
              <PlanButton plan={p.id}>Get {p.name}</PlanButton>
            )}
          </article>
        ))}
      </div>
      </div></section>

      {sub ? (
        <>
          <p className="muted">
            {sub.status === "paused"
              ? `${nameOf(sub.tier)} is paused.`
              : sub.endsAt
                ? `${nameOf(sub.tier)} is cancelled and stays on until ${day(sub.endsAt)}.`
                : sub.periodEnd
                  ? `${nameOf(sub.tier)} renews on ${day(sub.periodEnd)}.`
                  : null}
          </p>
          <PlanButton>Manage plan</PlanButton>
          <p className="muted">Switch plans, change your card, get invoices or cancel.</p>
        </>
      ) : view.on_sale ? (
        <p className="muted">Paid plans renew monthly until you cancel, and you can cancel here anytime. Tax may be added at checkout. Payments are handled by Stripe.</p>
      ) : null}
    </main>
  );
}
