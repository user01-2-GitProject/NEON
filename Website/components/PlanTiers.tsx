import type { ReactNode } from "react";
import type { publicPlans } from "@/lib/membership";
import { EPISODE_KINDS, kindsShare } from "@/lib/plan-words";

type Plans = ReturnType<typeof publicPlans>;
type Plan = Plans["plans"][number];

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "1 free episode a day for each show · Up to 15 min", from the plan everyone starts on. */
export function freeLine({ plans: [free] }: Plans): string {
  return `${many(free.standard_per_day, "free episode")} a day for each show · Up to ${free.max_minutes} min`;
}

// The four memberships, on the home page and on /plans. Every number comes from
// the settings (docs/MEMBERSHIP-CONTRACT.md, section 1), so both pages always
// say the same thing. The looks are in app/studio-home.css.
export default function PlanTiers({ memberships, action, foundingNote }: {
  memberships: Plans;
  /** What goes under a plan: a buy button, "Your plan"… */
  action?: (plan: Plan) => ReactNode;
  /** Honest founding-member line, only when Stripe still has the offer open. */
  foundingNote?: string | null;
}) {
  return (
    <>
      {foundingNote ? <p className="founding-offer">{foundingNote}</p> : null}
      <div className="studio-tiers">
        {memberships.plans.map((plan) => (
          <article key={plan.id} aria-label={plan.name}>
            <h3>{plan.name}</h3>
            <strong>{plan.price_label}{plan.price_cents > 0 && <small> / month</small>}</strong>
            <ul>
              <li>{many(plan.shows, "show")}</li>
              <li>{many(plan.standard_per_day, plan.price_cents ? "standard episode" : "free episode")} a day for each show</li>
              <li>Up to {plan.max_minutes} min per episode</li>
              <li>{plan.premium_per_month === 0 ? "No premium episodes" : memberships.premium_unit === "minutes"
                ? `${many(plan.premium_per_month, "premium minute")} per month`
                : `${many(plan.premium_per_month, "premium episode")} per month`}</li>
              {plan.voice_minutes > 0 && <li>{many(plan.voice_minutes, "cloned voice minute")} per month</li>}
              {plan.voice_minutes > 0 && memberships.credit_open && <li>Extra voice minutes use voice credit</li>}
            </ul>
            {action?.(plan)}
          </article>
        ))}
      </div>
      <section className="episode-kinds" aria-labelledby="episode-kinds-title">
        <h3 id="episode-kinds-title">What&apos;s a premium episode?</h3>
        <dl>
          <div><dt>Standard</dt><dd>{EPISODE_KINDS.standard}</dd></div>
          <div><dt>Premium</dt><dd>{EPISODE_KINDS.premium}</dd></div>
        </dl>
        <p>{kindsShare(memberships)}</p>
      </section>
    </>
  );
}
