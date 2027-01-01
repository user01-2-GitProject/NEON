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
    `${many(plan.standard_per_day, "standard episode")} a day for each show`,
    `Up to ${plan.max_minutes} minutes an episode`,
    ...(plan.premium_per_month > 0
      ? [`${plan.premium_per_month} premium ${view.premium_unit === "minutes" ? "minutes" : "episodes"} a month${soon(view.premium_open)}`]
      : []),
    ...(plan.voice_minutes > 0 ? [`${plan.voice_minutes} cloned voice minutes a month${soon(view.voices_open)}`] : []),
  ];
}

/** What each kind of episode is (jimmy, Dec 31: "so people understand what
 * they're getting"). Every page that offers premium episodes says it from here,
 * and lib/free-models.ts, lib/free-queue.ts and lib/membership.ts make it true. */
export const EPISODE_KINDS = {
  standard: "Researched and written by free AI. That's often busy, so your episode may wait in line, sometimes for hours.",
  premium: "Researched and written by the AI writer NEON pays for. It never waits in line for free AI.",
} as const;

/** How the two kinds are counted, and what they share. */
export function kindsShare(view: PlansView): string {
  const voices = view.voices_open
    ? "Both use the same free voices, and a premium one can use cloned voices where the plan includes them."
    : "Both use the same free voices for now.";
  return `Premium episodes are counted by the month and come on top of each show's standard episode every day. ${voices}`;
}

/** "Free accounts get 3 shows and 1 episode a day for each show." */
export function freeOffer(view: PlansView): string {
  const free = view.plans[0];
  return `Free accounts get ${many(free.shows, "show")} and ${many(free.standard_per_day, "episode")} a day for each show.`;
}

/** What sign-up shows about the plans. `soon`: the four plans haven't started. */
export interface SignupOffer { soon: boolean; free: string; premium: string; plans: { name: string; lines: string }[] }
