// What NEON sells: the one place plan names, prices and what's included live.
// Used by the plans page, the caps (lib/limits.ts), Stripe checkout
// (lib/stripe-billing.ts) and scripts/stripe-setup.ts. Safe in the browser.

export type Plan = "free" | "light" | "glow";
export type PaidPlan = Exclude<Plan, "free">;

export const PLAN_NAMES: Record<Plan, string> = { free: "Free", light: "NEON Light", glow: "NEON Glow" };

export type PlanCaps = { shows: number; episodesPerMonth: number; costCentsPerMonth: number };

// The cost cap is a backstop at 5 cents of script writing an episode; Haiku 5.5
// runs about 1 cent. It doesn't include the cost of paid voices.
export const PLAN_CAPS: Record<Plan, PlanCaps> = {
  free: { shows: 1, episodesPerMonth: 3, costCentsPerMonth: 15 },
  light: { shows: 3, episodesPerMonth: 12, costCentsPerMonth: 60 },
  glow: { shows: 5, episodesPerMonth: 30, costCentsPerMonth: 150 },
};

// Stripe product ids are fixed, so a subscription names its plan in the sandbox
// and live alike. Prices are found by lookup key: to change a price, edit it
// here and run scripts/stripe-setup.ts. People already subscribed keep theirs.
export const STRIPE_PLANS: Record<PaidPlan, { productId: string; lookupKey: string; cents: number }> = {
  light: { productId: "neon_light", lookupKey: "neon_light_monthly", cents: 199 },
  glow: { productId: "neon_glow", lookupKey: "neon_glow_monthly", cents: 599 },
};

export function isPaidPlan(value: unknown): value is PaidPlan {
  return value === "light" || value === "glow";
}

export function planPrice(plan: PaidPlan): string {
  return `$${(STRIPE_PLANS[plan].cents / 100).toFixed(2)}/mo`;
}
