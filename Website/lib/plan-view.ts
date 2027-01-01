// Which plan a page names as yours: the memberships once they are switched on
// (lib/membership-plans.ts, live), the old ones until then.
import { getMembershipConfig, membershipOf, publicPlans } from "@/lib/membership";
import { EPISODE_KINDS, planLines, freeOffer, type SignupOffer } from "@/lib/plan-words";
import { planOf } from "@/lib/limits";
import { PLAN_CAPS, PLAN_NAMES, type Plan } from "@/lib/plans";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** The plan's name for a person's own pages. */
export async function planNameOf(db: SqlFn, userId: string | undefined): Promise<{ name: string; free: boolean }> {
  const config = await getMembershipConfig();
  if (config.live) {
    const tier = userId ? (await membershipOf(db, userId)).tier : "listener";
    return { name: config.plans[tier].name, free: tier === "listener" };
  }
  const plan: Plan = userId ? await planOf(db, userId) : "free";
  return { name: PLAN_NAMES[plan], free: plan === "free" };
}

/** The four plans, as on the home page and /plans, and what a free account gets today. */
export async function signupOffer(): Promise<SignupOffer> {
  const view = publicPlans(await getMembershipConfig());
  const { shows, episodesPerMonth } = PLAN_CAPS.free;
  return {
    soon: !view.live,
    free: view.live ? freeOffer(view) : `Free accounts get ${shows} show${shows === 1 ? "" : "s"} and ${episodesPerMonth} episodes a month.`,
    premium: EPISODE_KINDS.premium,
    plans: view.plans.map((p) => {
      // Said once for a plan nobody can buy yet, not again for a part of it.
      const unsold = view.on_sale && Boolean(p.price_cents) && !p.on_sale;
      const lines = unsold ? [...planLines(view, p).map((l) => l.replace(" (coming soon)", "")), "Coming soon"] : planLines(view, p);
      return { name: p.price_cents ? `${p.name}, ${p.price_label}/mo` : `${p.name}, free`, lines: lines.map((l, i) => (i ? l.charAt(0).toLowerCase() + l.slice(1) : l)).join(", ") };
    }),
  };
}
