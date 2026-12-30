// Which plans the pages show: the memberships once they are switched on
// (lib/membership-plans.ts, live), the old ones until then.
import { getMembershipConfig, membershipOf, publicPlans } from "@/lib/membership";
import { planLines, freeOffer, type SignupOffer } from "@/lib/plan-words";
import { planOf } from "@/lib/limits";
import { PLAN_CAPS, PLAN_NAMES, planPrice, type Plan } from "@/lib/plans";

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

export async function signupOffer(): Promise<SignupOffer> {
  const view = publicPlans(await getMembershipConfig());
  if (view.live) {
    return {
      free: freeOffer(view),
      plans: view.plans.map((p) => ({ name: p.price_cents ? `${p.name}, ${p.price_label}/mo` : `${p.name}, free`, lines: planLines(view, p).join(", ") })),
    };
  }
  const shows = (p: Plan) => `${PLAN_CAPS[p].shows} show${PLAN_CAPS[p].shows === 1 ? "" : "s"}`;
  return {
    free: `Free accounts get ${shows("free")} and ${PLAN_CAPS.free.episodesPerMonth} episodes a month.`,
    plans: (["free", "light", "glow"] as const).map((p) => ({
      name: p === "free" ? PLAN_NAMES.free : `${PLAN_NAMES[p]}, ${planPrice(p)}`,
      lines: `${shows(p)}, ${PLAN_CAPS[p].episodesPerMonth} new episodes a month`,
    })),
  };
}
