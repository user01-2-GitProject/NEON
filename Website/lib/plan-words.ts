// The memberships in words, for every page that shows them: the Plans page,
// sign-up, the profile and the button that makes an episode. Safe in the browser.
import type { publicPlans } from "@/lib/membership";

export type PlansView = ReturnType<typeof publicPlans>;
export type PlanView = PlansView["plans"][number];

const many = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** What a plan comes with, one line each. What can't be had yet says so. */
export function planLines(view: PlansView, plan: PlanView): string[] {
  const soon = (open: boolean) => (open ? "" : " (coming soon)");
  return [
    many(plan.shows, "show"),
    `${many(plan.standard_per_day, "standard episode")} a day`,
    `Up to ${plan.max_minutes} minutes an episode`,
    ...(plan.premium_per_month > 0
      ? [`${plan.premium_per_month} premium ${view.premium_unit === "minutes" ? "minutes" : "episodes"} a month${soon(view.premium_open)}`]
      : []),
    ...(plan.voice_minutes > 0 ? [`${plan.voice_minutes} cloned voice minutes a month${soon(view.voices_open)}`] : []),
  ];
}

/** "Free accounts get 3 shows and 1 episode a day." */
export function freeOffer(view: PlansView): string {
  const free = view.plans[0];
  return `Free accounts get ${many(free.shows, "show")} and ${many(free.standard_per_day, "episode")} a day.`;
}

/** What sign-up shows about the plans. `soon`: the four plans haven't started. */
export interface SignupOffer { soon: boolean; free: string; plans: { name: string; lines: string }[] }
