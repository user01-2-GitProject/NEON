import Link from "next/link";
import { auth } from "@/auth";
import PlanButton from "@/components/PlanButton";
import PlanTiers from "@/components/PlanTiers";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { getMembershipConfig, membershipOf, publicPlans } from "@/lib/membership";
import { isPaidTier } from "@/lib/membership-plans";
import { PLAN_CAPS, PLAN_NAMES } from "@/lib/plans";
import { canBuy, currentSubscription, foundingOfferNote, readFoundingCoupon, stripeConfig } from "@/lib/stripe-billing";

import "../neon-home.css";
import "../studio-home.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const metadata = { title: "Plans | NEON", alternates: { canonical: "/plans" }, description: "Make your own podcasts with NEON. Start free, or get more shows and episodes each month." };

const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const { free } = PLAN_CAPS;

// The four memberships (jimmy, Dec 30), from the same settings as the home
// page. Nobody can pay for one until memberships are live, on sale and set up
// in Stripe: the button isn't drawn, and the checkout refuses too.
export default async function PlansPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const { done } = await searchParams;
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  const cfg = stripeConfig();
  const [config, sub, mine, founding] = await Promise.all([
    getMembershipConfig(),
    caller && cfg ? currentSubscription(sql, cfg, caller.userId) : null,
    caller ? membershipOf(sql, caller.userId) : null,
    cfg ? readFoundingCoupon(cfg) : null,
  ]);
  const memberships = publicPlans(config);
  const foundingNote = foundingOfferNote(founding, {
    creator: memberships.plans.find((p) => p.id === "creator")?.price_label ?? "$4.99",
    producer: memberships.plans.find((p) => p.id === "producer")?.price_label ?? "$9.99",
  });
  // Guests see the buttons once plans are really on sale; they sign up first.
  const onSale = config.live && config.onSale && canBuy(cfg, caller?.role === "owner" && caller.ownerApproved);
  // Until the switch, everyone is on the limits from before.
  const tier = config.live ? mine?.tier : null;
  const paidName = !sub ? "" : sub.tier ? memberships.plans.find((p) => p.id === sub.tier)?.name ?? "" : PLAN_NAMES[sub.plan];

  return (
    <main className="studio-plans">
      <div className="studio-shelf">
        <h1>Plans</h1>
        {done && !sub ? (
          <p role="status">Thanks! Your payment went through Stripe and your plan is switching on. Refresh this page in a moment.</p>
        ) : done ? (
          <p role="status">You&apos;re all set. {paidName} is on.</p>
        ) : null}
        {sub?.status === "past_due" || sub?.status === "unpaid" ? (
          <p role="alert"><strong>Your last payment didn&apos;t go through.</strong> Update your card to keep {paidName}.</p>
        ) : null}
        {config.live ? null : (
          <p>These plans start soon. Until then, a free account makes {free.shows} show and {free.episodesPerMonth} new episodes a month.</p>
        )}
        <p>Every plan includes custom hosts and publishing.</p>
        <PlanTiers
          memberships={memberships}
          foundingNote={foundingNote}
          action={({ id, name, on_sale }) =>
            id === tier ? <p className="plan-action"><b>Your plan</b></p>
            : !config.live && id === "listener" ? <p className="plan-action">Coming soon</p>
            : !isPaidTier(id) || sub ? null
            : !onSale || !on_sale ? <p className="plan-action">Coming soon</p>
            : !caller ? <p className="plan-action"><Link href="/signup?next=/plans" className="btn">Sign up to get {name}</Link></p>
            : <div className="plan-action"><PlanButton plan={id}>Get {name}</PlanButton></div>}
        />
        {sub ? (
          <>
            <p>
              {sub.endsAt ? `${paidName} is cancelled and stays on until ${day(sub.endsAt)}. ` : sub.periodEnd ? `${paidName} renews on ${day(sub.periodEnd)}. ` : null}
              Switch plans, change your card, get invoices or cancel under Manage plan.
            </p>
            <PlanButton>Manage plan</PlanButton>
          </>
        ) : (
          <p>Paid plans renew monthly until you cancel, and you can cancel here anytime. Tax may be added at checkout. Payments are handled by Stripe.</p>
        )}
      </div>
    </main>
  );
}
