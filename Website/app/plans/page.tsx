import Link from "next/link";
import { auth } from "@/auth";
import PlanButton from "@/components/PlanButton";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { CLONED_EPISODES_PER_MONTH, planOf } from "@/lib/limits";
import { getMembershipConfig, membershipOf, publicPlans } from "@/lib/membership";
import { PLAN_CAPS, PLAN_NAMES, planPrice, type Plan } from "@/lib/plans";
import { canBuy, currentSubscription, stripeConfig } from "@/lib/stripe-billing";

import MembershipPlans from "./MembershipPlans";
import "../neon-home.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Plans | NEON", alternates: { canonical: "/plans" }, description: "Make your own podcasts with NEON. Start free, or get more shows and episodes with a paid plan." };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const PLANS: Plan[] = ["free", "light", "glow"];
const EXTRAS: Record<Plan, string> = {
  free: "Free voices, or premium ones with your own key",
  light: "Free voices, or premium ones with your own key",
  glow: `Everything in Light, ${CLONED_EPISODES_PER_MONTH} episodes a month in your own cloned voice, and you can post in Live chat`,
};

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { done } = await searchParams;
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  const cfg = stripeConfig();
  const [plan, sub] = caller
    ? await Promise.all([planOf(sql, caller.userId), cfg ? currentSubscription(sql, cfg, caller.userId) : null])
    : (["free", null] as const);
  // Guests see the buttons once plans are really on sale; they sign up first.
  const onSale = canBuy(cfg, caller?.role === "owner" && caller.ownerApproved);
  const memberships = await getMembershipConfig();
  if (memberships.live) {
    const tier = caller ? (await membershipOf(sql, caller.userId)).tier : null;
    return <MembershipPlans view={publicPlans(memberships)} tier={tier} sub={sub} canBuy={onSale} done={Boolean(done)} />;
  }

  return (
    <main className="container" style={{ maxWidth: 560 }}>
      <h1>Plans</h1>
      {done && plan === "free" ? (
        <p className="panel" role="status">Thanks! Your payment went through Stripe and your plan is switching on. Refresh this page in a moment.</p>
      ) : done ? (
        <p className="panel" role="status">You&apos;re all set. {PLAN_NAMES[plan]} is on.</p>
      ) : null}
      {sub?.status === "past_due" || sub?.status === "unpaid" ? (
        <p className="panel error" role="alert">Your last payment didn&apos;t go through. Update your card to keep {PLAN_NAMES[sub.plan]}.</p>
      ) : null}

      <div className="signup-plans">
        {PLANS.map((p) => (
          <section key={p} className="signup-plan" aria-label={PLAN_NAMES[p]}>
            <strong>{PLAN_NAMES[p]}{p === "free" ? "" : `, ${planPrice(p)}`}</strong>
            <span>{PLAN_CAPS[p].shows} show{PLAN_CAPS[p].shows === 1 ? "" : "s"}, {PLAN_CAPS[p].episodesPerMonth} new episodes a month</span>
            <span>{EXTRAS[p]}</span>
            {caller && p === plan ? (
              <span><strong>Your plan</strong></span>
            ) : p === "free" || sub || plan === "glow" ? null : !onSale ? (
              <span className="muted">On sale soon</span>
            ) : !caller ? (
              <Link href="/signup?next=/plans" className="btn">Sign up to get {PLAN_NAMES[p]}</Link>
            ) : (
              <PlanButton plan={p}>Get {PLAN_NAMES[p]}</PlanButton>
            )}
          </section>
        ))}
      </div>

      {sub ? (
        <>
          <p className="muted">
            {sub.endsAt
              ? `${PLAN_NAMES[sub.plan]} is cancelled and stays on until ${day(sub.endsAt)}.`
              : sub.periodEnd
                ? `${PLAN_NAMES[sub.plan]} renews on ${day(sub.periodEnd)}.`
                : null}
          </p>
          <PlanButton>Manage plan</PlanButton>
          <p className="muted">Switch plans, change your card, get invoices or cancel.</p>
        </>
      ) : (
        <p className="muted">Paid plans renew monthly until you cancel, and you can cancel here anytime. Tax may be added at checkout. Payments are handled by Stripe.</p>
      )}
    </main>
  );
}
