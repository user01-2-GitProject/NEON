import type { ReactNode } from "react";
import type { publicPlans } from "@/lib/membership";

type Plans = ReturnType<typeof publicPlans>;
type Plan = Plans["plans"][number];

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "1 free episode a day · Up to 15 min", from the plan everyone starts on. */
export function freeLine({ plans: [free] }: Plans): string {
  return `${many(free.standard_per_day, "free episode")} a day · Up to ${free.max_minutes} min`;
}

// The four memberships, on the home page and on /plans. Every number comes from
// the settings (docs/MEMBERSHIP-CONTRACT.md, section 1), so both pages always
// say the same thing. The looks are in app/studio-home.css.
export default function PlanTiers({ memberships, action }: {
  memberships: Plans;
  /** What goes under a plan: a buy button, "Your plan"… */
  action?: (plan: Plan) => ReactNode;
}) {
  return (
    <div className="studio-tiers">
      {memberships.plans.map((plan) => (
        <article key={plan.id} aria-label={plan.name}>
          <h3>{plan.name}</h3>
          <strong>{plan.price_label}{plan.price_cents > 0 && <small> / month</small>}</strong>
          <ul>
            <li>{many(plan.shows, "show")}</li>
            <li>{many(plan.standard_per_day, plan.price_cents ? "standard episode" : "free episode")} a day</li>
            <li>Up to {plan.max_minutes} min per episode</li>
            <li>{plan.premium_per_month === 0 ? "No premium episodes" : memberships.premium_unit === "minutes"
              ? `${many(plan.premium_per_month, "premium minute")} per month`
              : `${many(plan.premium_per_month, "premium episode")} per month`}</li>
            <li>{plan.premium_per_month === 0 ? "Standard resources only" : "Premium resources included"}</li>
            {plan.voice_minutes > 0 && <li>{many(plan.voice_minutes, "cloned voice minute")} per month</li>}
            {plan.voice_minutes > 0 && memberships.credit_open && <li>Extra voice minutes use voice credit</li>}
          </ul>
          {action?.(plan)}
        </article>
      ))}
    </div>
  );
}
