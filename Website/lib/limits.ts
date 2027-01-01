// Per-user generation limits (cost guardrails). Owners are unlimited; every
// other user is capped over a rolling 30 days by episodes and by estimated LLM
// cost, and by how many shows they have. The caps depend on their plan and live
// in app_settings so they can change without a deploy.

import { effectiveRole } from "@/lib/auth";
import { advanceShowSlot } from "@/lib/cadence";
import { joinQueue } from "@/lib/free-queue";
import { liveMemberships, memberState, refuseEpisode, refuseShow, takeScheduled, voiceNeed } from "@/lib/membership";
import type { MembershipConfig } from "@/lib/membership-plans";
import { forMember, mayUseClonedVoices, voiceCredit } from "@/lib/resources";
import { PLAN_CAPS, PLAN_NAMES, type PaidPlan, type Plan, type PlanCaps } from "@/lib/plans";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const LIMIT_KEYS = {
  episodesPerMonth: "gen_limit_episodes_per_month",
  costCentsPerMonth: "gen_limit_cost_cents_per_month",
} as const;

export type Limits = { episodesPerMonth: number; costCentsPerMonth: number };

// Free plan. Used when a key is unset or not a non-negative integer.
export const DEFAULT_LIMITS: Limits = {
  episodesPerMonth: PLAN_CAPS.free.episodesPerMonth,
  costCentsPerMonth: PLAN_CAPS.free.costCentsPerMonth,
};

export type Usage = { episodes: number; costCents: number };

// Whose usage is checked: the user, whether they are an approved owner, and
// (when already known) their plan. Left out, it's looked up.
export type LimitSubject = { userId: string; isOwner: boolean; plan?: Plan };

export type LimitDecision =
  | { allowed: true; unlimited: boolean }
  | { allowed: false; reason: string; limit: "episodes" | "cost" | "shows" };

function parseCap(raw: string | null | undefined, fallback: number): number {
  if (raw == null || !/^\d+$/.test(raw.trim())) return fallback;
  return Number(raw.trim());
}

export function parseLimits(settings: Record<string, string | null | undefined>): Limits {
  return {
    episodesPerMonth: parseCap(settings[LIMIT_KEYS.episodesPerMonth], DEFAULT_LIMITS.episodesPerMonth),
    costCentsPerMonth: parseCap(settings[LIMIT_KEYS.costCentsPerMonth], DEFAULT_LIMITS.costCentsPerMonth),
  };
}

// Paid caps (lib/plans.ts) can be overridden in app_settings as light_limit_*
// and glow_limit_*. A paid cap never lowers a free cap: the larger one wins.
export async function getPaidCaps(db: SqlFn, plan: PaidPlan): Promise<PlanCaps> {
  const keys = {
    shows: `${plan}_limit_shows`,
    episodesPerMonth: `${plan}_limit_episodes_per_month`,
    costCentsPerMonth: `${plan}_limit_cost_cents_per_month`,
  };
  const rows = (await db`
    select key, value from app_settings
    where key in (${keys.shows}, ${keys.episodesPerMonth}, ${keys.costCentsPerMonth})
  `) as { key: string; value: string | null }[];
  const v = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  const defaults = PLAN_CAPS[plan];
  return {
    shows: parseCap(v[keys.shows], defaults.shows),
    episodesPerMonth: parseCap(v[keys.episodesPerMonth], defaults.episodesPerMonth),
    costCentsPerMonth: parseCap(v[keys.costCentsPerMonth], defaults.costCentsPerMonth),
  };
}

/** Monthly caps for a paying member: the larger of the free and paid caps. */
export function withPaid(limits: Limits, paid: Limits): Limits {
  return {
    episodesPerMonth: Math.max(limits.episodesPerMonth, paid.episodesPerMonth),
    costCentsPerMonth: Math.max(limits.costCentsPerMonth, paid.costCentsPerMonth),
  };
}

/** The monthly caps that apply to a plan. */
export async function getPlanLimits(db: SqlFn, plan: Plan): Promise<Limits> {
  if (plan === "free") return getLimits(db);
  const [limits, paid] = await Promise.all([getLimits(db), getPaidCaps(db, plan)]);
  return withPaid(limits, paid);
}

// A D1/SQLite flag can arrive as boolean true, the number 1, or the
// string "1" depending on the driver and round-trip; all three mean "on".
function isFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

/** Paid voices on NEON's own keys are for approved owners. Members on any plan bring their own key. */
export async function usesNeonVoiceKeys(db: SqlFn, userId: string): Promise<boolean> {
  const rows = (await db`select role, email, owner_approved from users where id = ${userId} limit 1`) as { role: string; email: string; owner_approved: unknown }[];
  return effectiveRole(rows[0]?.role, rows[0]?.email) === "owner" && isFlag(rows[0]?.owner_approved);
}

// users.is_subscriber means Glow and users.is_lights means Light.
function planFromFlags(row: { is_subscriber?: unknown; is_lights?: unknown } | undefined): Plan {
  if (isFlag(row?.is_subscriber)) return "glow";
  return isFlag(row?.is_lights) ? "light" : "free";
}

/** The plan on a user's account (owners aren't special here). */
export async function planOf(db: SqlFn, userId: string): Promise<Plan> {
  const rows = (await db`select is_subscriber, is_lights from users where id = ${userId} limit 1`) as {
    is_subscriber: unknown; is_lights: unknown;
  }[];
  return planFromFlags(rows[0]);
}

async function subjectPlan(db: SqlFn, subject: LimitSubject): Promise<Plan> {
  return subject.plan ?? planOf(db, subject.userId);
}

export async function getLimits(db: SqlFn): Promise<Limits> {
  const rows = (await db`
    select key, value from app_settings
    where key in (${LIMIT_KEYS.episodesPerMonth}, ${LIMIT_KEYS.costCentsPerMonth})
  `) as { key: string; value: string | null }[];
  return parseLimits(Object.fromEntries(rows.map((row) => [row.key, row.value])));
}

// Upper bound for an owner-entered cap: generous, but rules out typos like 1e12.
export const LIMIT_INPUT_MAX = 1_000_000;

function capInput(value: unknown, field: string): { value: number } | { error: string } {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return { error: `${field} needs to be a whole number, 0 or more.` };
  }
  if (value > LIMIT_INPUT_MAX) return { error: `${field} can be ${LIMIT_INPUT_MAX} at most.` };
  return { value };
}

// Validates POST /api/limits { episodes_per_month, cost_cents_per_month }. Both are
// required; 0 is allowed (it blocks non-owner generation entirely).
export function parseLimitsInput(body: unknown): { limits: Limits } | { error: string } {
  const input: Record<string, unknown> =
    body !== null && typeof body === "object" ? Object.fromEntries(Object.entries(body)) : {};
  const episodes = capInput(input.episodes_per_month, "episodes_per_month");
  if ("error" in episodes) return episodes;
  const cost = capInput(input.cost_cents_per_month, "cost_cents_per_month");
  if ("error" in cost) return cost;
  return { limits: { episodesPerMonth: episodes.value, costCentsPerMonth: cost.value } };
}

// Upserts both caps into app_settings (only these two keys).
export async function saveLimits(db: SqlFn, limits: Limits): Promise<void> {
  await db`
    insert into app_settings (key, value, updated_at)
    values (${LIMIT_KEYS.episodesPerMonth}, ${String(limits.episodesPerMonth)}, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
           (${LIMIT_KEYS.costCentsPerMonth}, ${String(limits.costCentsPerMonth)}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  `;
}

// Generations in the last 30 days on shows the user owns. Finished runs and
// ones still in flight both count, so parallel requests can't slip past the
// cap; `excludeRunIds` leaves out runs the caller is about to decide on.
export async function getUsage(db: SqlFn, userId: string, excludeRunIds: string[] = []): Promise<Usage> {
  const rows = (await db`
    select
      count(*) filter (
        where r.status = 'done' or (r.status = 'running' and r.id not in (select value from json_each(${excludeRunIds})))
      ) as episodes,
      coalesce(sum(r.cost_cents) filter (where r.status = 'done'), 0) as cost_cents
    from runs r
    join shows s on s.id = r.show_id
    where s.user_id = ${userId}
      and r.started_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')
  `) as { episodes: string | number; cost_cents: string | number }[];
  return { episodes: Number(rows[0]?.episodes ?? 0), costCents: Number(rows[0]?.cost_cents ?? 0) };
}

export function decideGeneration(opts: { isOwner: boolean; usage: Usage; limits: Limits }): LimitDecision {
  if (opts.isOwner) return { allowed: true, unlimited: true };
  const { usage, limits } = opts;
  if (usage.episodes >= limits.episodesPerMonth) {
    return {
      allowed: false,
      limit: "episodes",
      reason: `You've made all ${limits.episodesPerMonth} episodes your plan includes in 30 days. Get a bigger plan at /plans, or wait for older ones to age out.`,
    };
  }
  if (usage.costCents >= limits.costCentsPerMonth) {
    return {
      allowed: false,
      limit: "cost",
      reason: `You've used your plan's $${(limits.costCentsPerMonth / 100).toFixed(2)} episode budget for 30 days. Get a bigger plan at /plans, or wait for older episodes to age out.`,
    };
  }
  return { allowed: true, unlimited: false };
}

// The user a show's generation is charged to: its owner (shows.user_id).
// Shows created before ownership was recorded have no owner; only owners could
// create shows then, so they are treated as owner shows (unlimited).
export async function showSubject(db: SqlFn, showId: string): Promise<LimitSubject | null> {
  const rows = (await db`
    select u.id, u.role, u.email, u.owner_approved, u.is_subscriber, u.is_lights
    from shows s join users u on u.id = s.user_id
    where s.id = ${showId}
    limit 1
  `) as { id: string; role: string; email: string; owner_approved: boolean; is_subscriber?: unknown; is_lights?: unknown }[];
  const row = rows[0];
  if (!row) return null;
  return { userId: row.id, isOwner: effectiveRole(row.role, row.email) === "owner" && row.owner_approved === true, plan: planFromFlags(row) };
}

// One check for an on-demand generation.
export async function checkGeneration(db: SqlFn, subject: LimitSubject | null): Promise<LimitDecision> {
  if (!subject || subject.isOwner) return { allowed: true, unlimited: true };
  const [usage, limits] = await Promise.all([
    getUsage(db, subject.userId),
    subjectPlan(db, subject).then((plan) => getPlanLimits(db, plan)),
  ]);
  return decideGeneration({ isOwner: false, usage, limits });
}

export type ScheduledCandidate = { runId: string; subject: LimitSubject | null };

// Decides a claimed scheduler batch in order. Each user's prior usage is
// counted once (excluding the batch itself, whose runs are already marked
// running), then every approved run in the batch counts toward the next one.
export function planScheduledRuns(
  candidates: ScheduledCandidate[],
  usageByUser: Map<string, Usage>,
  limitsByPlan: Record<Plan, Limits>,
): { allowed: string[]; skipped: { runId: string; reason: string }[] } {
  const allowed: string[] = [];
  const skipped: { runId: string; reason: string }[] = [];
  const approvedByUser = new Map<string, number>();
  for (const { runId, subject } of candidates) {
    if (!subject || subject.isOwner) {
      allowed.push(runId);
      continue;
    }
    const prior = usageByUser.get(subject.userId) ?? { episodes: 0, costCents: 0 };
    const approved = approvedByUser.get(subject.userId) ?? 0;
    const decision = decideGeneration({
      isOwner: false,
      usage: { episodes: prior.episodes + approved, costCents: prior.costCents },
      limits: limitsByPlan[subject.plan ?? "free"],
    });
    if (decision.allowed) {
      allowed.push(runId);
      approvedByUser.set(subject.userId, approved + 1);
    } else {
      skipped.push({ runId, reason: decision.reason });
    }
  }
  return { allowed, skipped };
}

// Looks up who each claimed run is charged to and their usage, then plans the batch.
export async function decideScheduledBatch(
  db: SqlFn,
  claimed: { id: string; show_id: string }[],
): Promise<{ allowed: string[]; skipped: { runId: string; reason: string }[] }> {
  const candidates: ScheduledCandidate[] = [];
  for (const run of claimed) candidates.push({ runId: run.id, subject: await showSubject(db, run.show_id) });
  const memberships = candidates.length ? await liveMemberships() : null;
  if (memberships) return scheduleMembers(db, memberships, candidates);
  const limited = [...new Set(candidates.flatMap((c) => (c.subject && !c.subject.isOwner ? [c.subject.userId] : [])))];
  if (limited.length === 0) return { allowed: claimed.map((run) => run.id), skipped: [] };
  const [free, light, glow] = await Promise.all([getLimits(db), getPaidCaps(db, "light"), getPaidCaps(db, "glow")]);
  const claimedIds = claimed.map((run) => run.id);
  const usageByUser = new Map<string, Usage>();
  for (const userId of limited) usageByUser.set(userId, await getUsage(db, userId, claimedIds));
  return planScheduledRuns(candidates, usageByUser, { free, light: withPaid(free, light), glow: withPaid(free, glow) });
}

/** Memberships on: NEON's own shows go ahead, and a member's scheduled episode
 * is that show's free one for the day. It joins the line, so it is in neither list. */
async function scheduleMembers(db: SqlFn, config: MembershipConfig, candidates: ScheduledCandidate[]) {
  const allowed: string[] = [];
  const skipped: { runId: string; reason: string }[] = [];
  for (const { runId, subject } of candidates) {
    if (!subject || subject.isOwner) {
      allowed.push(runId);
      continue;
    }
    const [show] = (await db`
      select s.id, s.target_minutes, s.voice_id, s.hosts from runs r join shows s on s.id = r.show_id where r.id = ${runId}
    `) as { id: string; target_minutes: number; voice_id: string | null; hosts: { voice?: string }[] | null }[];
    const state = await memberState(db, subject.userId, config);
    // Nobody is there to agree to a price, so a schedule never spends credit.
    const need = show && (await voiceNeed(show, subject.userId, config));
    if (need && (need.clone || need.paid.length)) {
      skipped.push({ runId, reason: "Scheduled episodes are standard ones, and this show uses a cloned or paid voice. Pick a free voice or add your own key to keep the schedule." });
    } else if (await takeScheduled(db, state, { userId: subject.userId, showId: show?.id ?? "", runId, minutes: Math.min(show?.target_minutes ?? 1, state.rules.maxMinutes) })) {
      await joinQueue(db, runId);
    } else {
      skipped.push({ runId, reason: refuseEpisode(state, "standard", 0, show?.id ?? "")?.error ?? "Today's free episode was already used." });
    }
  }
  return { allowed, skipped };
}

// Records a scheduled run as skipped (not retried) and moves the show to its
// next slot, so the scheduler doesn't keep re-claiming the capped slot.
export async function skipScheduledRun(db: SqlFn, runId: string, reason: string): Promise<void> {
  const rows = (await db`
    update runs set
      status = 'skipped', error = ${reason}, next_attempt_at = null, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${runId} and status = 'running'
    returning show_id, scheduled_for
  `) as { show_id: string; scheduled_for: string | null }[];
  const run = rows[0];
  if (run?.scheduled_for) await advanceShowSlot(db, run.show_id, run.scheduled_for);
}

// Free tier: how many shows a non-owner may have at once. Owners are
// unlimited. Stored in app_settings so it can change without a deploy.
export const SHOW_LIMIT_KEY = "gen_limit_shows_per_user";
export const DEFAULT_SHOW_LIMIT = PLAN_CAPS.free.shows;

/** `ahead`: shows made by the same request before this one. */
export async function checkShowCreation(db: SqlFn, subject: LimitSubject, ahead = 0): Promise<LimitDecision> {
  if (subject.isOwner) return { allowed: true, unlimited: true };
  const memberships = await liveMemberships();
  if (memberships) {
    const refusal = refuseShow(await memberState(db, subject.userId, memberships), ahead);
    return refusal ? { allowed: false, limit: "shows", reason: refusal.error } : { allowed: true, unlimited: false };
  }
  const [settings, counted] = (await Promise.all([
    db`select value from app_settings where key = ${SHOW_LIMIT_KEY}`,
    db`select count(*) as n from shows where user_id = ${subject.userId}`,
  ])) as [{ value: string | null }[], { n: string | number }[]];
  let cap = parseCap(settings[0]?.value, DEFAULT_SHOW_LIMIT);
  const plan = await subjectPlan(db, subject);
  if (plan !== "free") cap = Math.max(cap, (await getPaidCaps(db, plan)).shows);
  const have = Number(counted[0]?.n ?? 0);
  if (have >= cap) {
    return {
      allowed: false,
      limit: "shows",
      reason:
        plan === "glow"
          ? `NEON Glow accounts can have ${cap} show${cap === 1 ? "" : "s"}. Delete one to make another.`
          : `${PLAN_NAMES[plan]} accounts can have ${cap} show${cap === 1 ? "" : "s"}. Delete one to make another, or get a bigger plan at /plans.`,
    };
  }
  return { allowed: true, unlimited: false };
}

/** Episodes a NEON Glow member can have read in cloned voices every 30 days. */
export const CLONED_EPISODES_PER_MONTH = 4;

const CLONES_NEED_GLOW = "Cloned voices come with NEON Glow. Get it at /plans, or pick a free voice.";

const CLONES_ARE_PREMIUM = "Cloned voices are part of premium episodes on some plans. Pick a free voice for this one.";

/** Why this show's creator can't use cloned voices at all, or null when they can. */
export async function clonePlanRefusal(db: SqlFn, showId: string): Promise<string | null> {
  const subject = await showSubject(db, showId);
  const memberships = subject && !subject.isOwner ? await liveMemberships() : null;
  if (memberships) {
    const { rules } = await memberState(db, subject!.userId, memberships);
    if (!memberships.voicesOpen) return "Cloned voices aren't open yet. Pick a free voice.";
    return rules.voiceMinutes > 0 ? null : `${rules.name} doesn't come with cloned voices. Pick a free voice, or a bigger plan.`;
  }
  return !subject || subject.isOwner || subject.plan === "glow" ? null : CLONES_NEED_GLOW;
}

/** The same, for reading an episode: also stops once the month's cloned episodes are used. */
export async function cloneEpisodeRefusal(db: SqlFn, showId: string): Promise<string | null> {
  const subject = await showSubject(db, showId);
  // No owner: one of NEON's shows, unless a member deleted their account just now.
  if (!subject) return forMember() ? CLONES_ARE_PREMIUM : null;
  if (subject.isOwner) return null;
  // Counted when the premium episode was asked for (lib/membership.ts).
  if (await liveMemberships()) return mayUseClonedVoices() || voiceCredit() ? null : CLONES_ARE_PREMIUM;
  if (subject.plan !== "glow") return CLONES_NEED_GLOW;
  const rows = (await db`
    select count(*) as n from runs r join shows s on s.id = r.show_id
    where s.user_id = ${subject.userId} and r.status = 'done'
      and r.started_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-30 days')
      and (s.voice_id like 'clone:%' or s.hosts like '%"clone:%')
  `) as { n: string | number }[];
  return Number(rows[0]?.n ?? 0) < CLONED_EPISODES_PER_MONTH
    ? null
    : `You've used all ${CLONED_EPISODES_PER_MONTH} cloned-voice episodes NEON Glow includes in 30 days. Pick a free voice, or wait for older ones to age out.`;
}
