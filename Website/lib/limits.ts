// Per-user generation limits (cost guardrails). Owners are unlimited; every
// other user is capped per rolling 24 hours by episodes and by estimated
// LLM cost. Caps live in app_settings so they can change without a deploy.

import { advanceShowSlot } from "@/lib/cadence";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const LIMIT_KEYS = {
  episodesPerDay: "gen_limit_episodes_per_day",
  costCentsPerDay: "gen_limit_cost_cents_per_day",
} as const;

export type Limits = { episodesPerDay: number; costCentsPerDay: number };

// Used when a key is unset or not a non-negative integer.
// Sized so free users cost little: about 1 cent an episode on Haiku 5.5.
export const DEFAULT_LIMITS: Limits = { episodesPerDay: 1, costCentsPerDay: 5 };

export type Usage = { episodes: number; costCents: number };

// Whose usage is checked: the user, whether they are an approved owner, and
// (when already known) whether they have NEON Glow. Left out, it's looked up.
export type LimitSubject = { userId: string; isOwner: boolean; isSubscriber?: boolean };

// NEON Glow caps (users.is_subscriber). Like the free caps they live in
// app_settings so pricing tweaks don't need a deploy. A Plus cap never lowers
// a free cap: the larger of the two wins.
export const PLUS_KEYS = {
  shows: "plus_limit_shows_per_user",
  episodesPerDay: "plus_limit_episodes_per_day",
  costCentsPerDay: "plus_limit_cost_cents_per_day",
} as const;
export type PlusCaps = { shows: number; episodesPerDay: number; costCentsPerDay: number };
// Glow at $4.99/mo keeps about $4.24 after Google. 2 episodes a day at about
// 1 cent each (Haiku 5.5) costs under $1 a month for a maxed-out user.
export const DEFAULT_PLUS_CAPS: PlusCaps = { shows: 3, episodesPerDay: 2, costCentsPerDay: 10 };

export type LimitDecision =
  | { allowed: true; unlimited: boolean }
  | { allowed: false; reason: string; limit: "episodes" | "cost" | "shows" };

function parseCap(raw: string | null | undefined, fallback: number): number {
  if (raw == null || !/^\d+$/.test(raw.trim())) return fallback;
  return Number(raw.trim());
}

export function parseLimits(settings: Record<string, string | null | undefined>): Limits {
  return {
    episodesPerDay: parseCap(settings[LIMIT_KEYS.episodesPerDay], DEFAULT_LIMITS.episodesPerDay),
    costCentsPerDay: parseCap(settings[LIMIT_KEYS.costCentsPerDay], DEFAULT_LIMITS.costCentsPerDay),
  };
}

export async function getPlusCaps(db: SqlFn): Promise<PlusCaps> {
  const rows = (await db`
    select key, value from app_settings
    where key in (${PLUS_KEYS.shows}, ${PLUS_KEYS.episodesPerDay}, ${PLUS_KEYS.costCentsPerDay})
  `) as { key: string; value: string | null }[];
  const v = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  return {
    shows: parseCap(v[PLUS_KEYS.shows], DEFAULT_PLUS_CAPS.shows),
    episodesPerDay: parseCap(v[PLUS_KEYS.episodesPerDay], DEFAULT_PLUS_CAPS.episodesPerDay),
    costCentsPerDay: parseCap(v[PLUS_KEYS.costCentsPerDay], DEFAULT_PLUS_CAPS.costCentsPerDay),
  };
}

/** Daily caps for a Plus member: the larger of the free and Plus caps. */
export function withPlus(limits: Limits, plus: PlusCaps): Limits {
  return {
    episodesPerDay: Math.max(limits.episodesPerDay, plus.episodesPerDay),
    costCentsPerDay: Math.max(limits.costCentsPerDay, plus.costCentsPerDay),
  };
}

// A D1/SQLite flag can arrive as boolean true, the number 1, or the
// string "1" depending on the driver and round-trip; all three mean "on".
function isFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

/** Owners and NEON Glow members get every voice; other plans can bring personal provider keys. */
export async function voicePlanOf(db: SqlFn, userId: string): Promise<"free" | "lights" | "glow"> {
  const rows = (await db`select role, owner_approved, is_subscriber, is_lights from users where id = ${userId} limit 1`) as {
    role: string; owner_approved: unknown; is_subscriber: unknown; is_lights: unknown;
  }[];
  const u = rows[0];
  if (!u) return "free";
  if ((u.role === "owner" && isFlag(u.owner_approved)) || isFlag(u.is_subscriber)) return "glow";
  return isFlag(u.is_lights) ? "lights" : "free";
}

async function hasPlus(db: SqlFn, subject: LimitSubject): Promise<boolean> {
  if (subject.isSubscriber !== undefined) return subject.isSubscriber;
  const rows = (await db`select is_subscriber from users where id = ${subject.userId} limit 1`) as { is_subscriber: unknown }[];
  return isFlag(rows[0]?.is_subscriber);
}

export async function getLimits(db: SqlFn): Promise<Limits> {
  const rows = (await db`
    select key, value from app_settings
    where key in (${LIMIT_KEYS.episodesPerDay}, ${LIMIT_KEYS.costCentsPerDay})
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

// Validates POST /api/limits { episodes_per_day, cost_cents_per_day }. Both are
// required; 0 is allowed (it blocks non-owner generation entirely).
export function parseLimitsInput(body: unknown): { limits: Limits } | { error: string } {
  const input: Record<string, unknown> =
    body !== null && typeof body === "object" ? Object.fromEntries(Object.entries(body)) : {};
  const episodes = capInput(input.episodes_per_day, "episodes_per_day");
  if ("error" in episodes) return episodes;
  const cost = capInput(input.cost_cents_per_day, "cost_cents_per_day");
  if ("error" in cost) return cost;
  return { limits: { episodesPerDay: episodes.value, costCentsPerDay: cost.value } };
}

// Upserts both caps into app_settings (only these two keys).
export async function saveLimits(db: SqlFn, limits: Limits): Promise<void> {
  await db`
    insert into app_settings (key, value, updated_at)
    values (${LIMIT_KEYS.episodesPerDay}, ${String(limits.episodesPerDay)}, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
           (${LIMIT_KEYS.costCentsPerDay}, ${String(limits.costCentsPerDay)}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  `;
}

// Generations in the last 24 hours on shows the user owns. Finished runs and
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
      and r.started_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-24 hours')
  `) as { episodes: string | number; cost_cents: string | number }[];
  return { episodes: Number(rows[0]?.episodes ?? 0), costCents: Number(rows[0]?.cost_cents ?? 0) };
}

export function decideGeneration(opts: { isOwner: boolean; usage: Usage; limits: Limits }): LimitDecision {
  if (opts.isOwner) return { allowed: true, unlimited: true };
  const { usage, limits } = opts;
  if (usage.episodes >= limits.episodesPerDay) {
    return {
      allowed: false,
      limit: "episodes",
      reason: `You've made today's ${limits.episodesPerDay} episodes. More tomorrow, or ask an owner to raise the limit.`,
    };
  }
  if (usage.costCents >= limits.costCentsPerDay) {
    return {
      allowed: false,
      limit: "cost",
      reason: `You've used today's $${(limits.costCentsPerDay / 100).toFixed(2)} episode budget. More tomorrow, or ask an owner to raise the limit.`,
    };
  }
  return { allowed: true, unlimited: false };
}

// The user a show's generation is charged to: its owner (shows.user_id).
// Shows created before ownership was recorded have no owner; only owners could
// create shows then, so they are treated as owner shows (unlimited).
export async function showSubject(db: SqlFn, showId: string): Promise<LimitSubject | null> {
  const rows = (await db`
    select u.id, u.role, u.owner_approved, u.is_subscriber
    from shows s join users u on u.id = s.user_id
    where s.id = ${showId}
    limit 1
  `) as { id: string; role: string; owner_approved: boolean; is_subscriber?: unknown }[];
  const row = rows[0];
  if (!row) return null;
  const isSubscriber = isFlag(row.is_subscriber);
  return { userId: row.id, isOwner: row.role === "owner" && row.owner_approved === true, isSubscriber };
}

// One check for an on-demand generation.
export async function checkGeneration(db: SqlFn, subject: LimitSubject | null): Promise<LimitDecision> {
  if (!subject || subject.isOwner) return { allowed: true, unlimited: true };
  const [usage, limits, plus] = await Promise.all([getUsage(db, subject.userId), getLimits(db), hasPlus(db, subject)]);
  return decideGeneration({ isOwner: false, usage, limits: plus ? withPlus(limits, await getPlusCaps(db)) : limits });
}

export type ScheduledCandidate = { runId: string; subject: LimitSubject | null };

// Decides a claimed scheduler batch in order. Each user's prior usage is
// counted once (excluding the batch itself, whose runs are already marked
// running), then every approved run in the batch counts toward the next one.
export function planScheduledRuns(
  candidates: ScheduledCandidate[],
  usageByUser: Map<string, Usage>,
  limits: Limits,
  plusLimits: Limits = limits,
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
      limits: subject.isSubscriber ? plusLimits : limits,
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
  const limited = [...new Set(candidates.flatMap((c) => (c.subject && !c.subject.isOwner ? [c.subject.userId] : [])))];
  if (limited.length === 0) return { allowed: claimed.map((run) => run.id), skipped: [] };
  const limits = await getLimits(db);
  const anyPlus = candidates.some((c) => c.subject?.isSubscriber && !c.subject.isOwner);
  const plusLimits = anyPlus ? withPlus(limits, await getPlusCaps(db)) : limits;
  const claimedIds = claimed.map((run) => run.id);
  const usageByUser = new Map<string, Usage>();
  for (const userId of limited) usageByUser.set(userId, await getUsage(db, userId, claimedIds));
  return planScheduledRuns(candidates, usageByUser, limits, plusLimits);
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
export const DEFAULT_SHOW_LIMIT = 1;

export async function checkShowCreation(db: SqlFn, subject: LimitSubject): Promise<LimitDecision> {
  if (subject.isOwner) return { allowed: true, unlimited: true };
  const [settings, counted] = (await Promise.all([
    db`select value from app_settings where key = ${SHOW_LIMIT_KEY}`,
    db`select count(*) as n from shows where user_id = ${subject.userId}`,
  ])) as [{ value: string | null }[], { n: string | number }[]];
  let cap = parseCap(settings[0]?.value, DEFAULT_SHOW_LIMIT);
  const plus = await hasPlus(db, subject);
  if (plus) cap = Math.max(cap, (await getPlusCaps(db)).shows);
  const have = Number(counted[0]?.n ?? 0);
  if (have >= cap) {
    return {
      allowed: false,
      limit: "shows",
      reason: plus
        ? `NEON Glow accounts can have ${cap} show${cap === 1 ? "" : "s"}. Delete one to make another.`
        : `Free accounts can have ${cap} show${cap === 1 ? "" : "s"}. Delete one to make another, or get NEON Glow for more.`,
    };
  }
  return { allowed: true, unlimited: false };
}
