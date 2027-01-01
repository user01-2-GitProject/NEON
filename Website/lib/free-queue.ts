// The line for standard episodes. They run on free AI only, which has a daily
// limit and is often busy, so an episode waits here instead of failing or
// turning to a paid model. Oldest first. Something looks at the line when an
// episode is asked for, when one finishes, and every minute (worker.ts).
import type { enqueueJob, Job } from "@/lib/jobs";
import { liveMemberships, standardCeiling, type MemberState } from "@/lib/membership";
import type { MembershipConfig } from "@/lib/membership-plans";
import { NOT_ALLOWED_STATUS } from "@/lib/resources";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** Tries before an episode gives up, spread over most of a day. */
export const MAX_FREE_TRIES = 12;
/** No sign of life for this long while writing: the worker is gone.
 * Under the 10 minutes after which lib/reap-runs.ts would fail it. */
const QUIET_MINUTES = 9;

/** Minutes until the next try: 5, 10, 20, 40, then every 2 hours. */
export const waitMinutes = (tries: number): number => Math.min(120, 5 * 2 ** Math.max(0, tries - 1));

export type WaitingFor = "turn" | "free_ai" | "tomorrow";

/** Free AI requests the whole site has made today (UTC, as the limit counts).
 * Models refused by our own list were never asked. */
async function requestsToday(db: SqlFn): Promise<number> {
  const rows = (await db`
    select count(*) as n from llm_calls
    where created_at >= strftime('%Y-%m-%dT00:00:00.000Z','now') and model like '%:free%' and model not like ${`%(${NOT_ALLOWED_STATUS})%`}
  `) as { n: number }[];
  return Number(rows[0]?.n ?? 0);
}

const freeLeftToday = async (db: SqlFn, config: MembershipConfig) => (await requestsToday(db)) < config.freeRequestsPerDay - config.freeRequestsReserved;

const nextUtcDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();

export interface StartedRun { id: string; show_id: string; scheduled_for: string | null }
type Start = (run: StartedRun) => Promise<void>;

/** Hands a run to the job queue, the way pressing the button does. The two
 * functions are passed in, because lib/run-job.ts looks at this line itself. */
export const startWith = (enqueue: typeof enqueueJob, runJob: (job: Job) => Promise<void>): Start => async (run) => {
  const job: Job = run.scheduled_for
    ? { kind: "generate", runId: run.id, args: [run.show_id, undefined, { id: run.id, scheduledFor: run.scheduled_for }] }
    : { kind: "generate", runId: run.id, args: [run.show_id, "external", undefined, undefined, run.id], finishAudio: true };
  await enqueue(job, () => runJob(job));
};

/** Starts as many waiting episodes as there is room for. Safe to call at any
 * time and from several places at once: each claim is one statement. */
export async function pumpFreeQueue(db: SqlFn, start: Start): Promise<number> {
  const config = await liveMemberships();
  if (!config) return 0;
  await rescueLostRuns(db);
  let started = 0;
  while (started < config.freeAtOnce && (await freeLeftToday(db, config))) {
    const claimed = (await db`
      update runs set status = 'running', attempt_count = attempt_count + 1, next_attempt_at = null, error = null, finished_at = null,
        started_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = (
          select id from runs
          where status = 'queued' and resources = 'free' and queued_at is not null
            and coalesce(next_attempt_at, '') <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
          order by queued_at, id limit 1
        )
        and (select count(*) from runs where status = 'running' and resources = 'free' and episode_id is null) < ${config.freeAtOnce}
      returning id, show_id, scheduled_for
    `) as StartedRun[];
    if (!claimed[0]) break;
    try {
      await start(claimed[0]);
    } catch (err) {
      await waitAgain(db, claimed[0].id, "Couldn't start it.");
      throw err;
    }
    started++;
  }
  return started;
}

/** A standard episode whose worker died goes back in line. */
async function rescueLostRuns(db: SqlFn): Promise<void> {
  const lost = (await db`
    select id from runs
    where status = 'running' and resources = 'free' and queued_at is not null and episode_id is null
      and coalesce(heartbeat_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`-${QUIET_MINUTES} minutes`})
  `) as { id: string }[];
  for (const run of lost) await waitAgain(db, run.id, "It stopped part way.");
}

/** Back in line for a later try. False when it isn't a standard episode, was
 * cancelled, already has its script or has had all its tries. */
export async function waitAgain(db: SqlFn, runId: string, why: string): Promise<boolean> {
  const rows = (await db`select attempt_count from runs where id = ${runId}`) as { attempt_count: number }[];
  const tries = Number(rows[0]?.attempt_count ?? 0);
  if (tries >= MAX_FREE_TRIES) {
    await db`
      update runs set status = 'failed', error = 'The free AI was too busy to make this episode. It didn''t use up a free episode, so you can ask for it again.',
        finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId} and status = 'running' and resources = 'free' and queued_at is not null and model is null
    `;
    return false;
  }
  const back = (await db`
    update runs set status = 'queued', error = ${why}, finished_at = null,
      next_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${waitMinutes(tries)} minutes`})
    where id = ${runId} and status in ('running', 'failed') and resources = 'free' and queued_at is not null and model is null
    returning id
  `) as unknown[];
  return back.length > 0;
}

/** A run the schedule started joins the line instead. */
export async function joinQueue(db: SqlFn, runId: string): Promise<void> {
  await db`
    update runs set status = 'queued', resources = 'free', queued_at = coalesce(queued_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      next_attempt_at = null, attempt_count = max(0, attempt_count - 1)
    where id = ${runId} and status = 'running'
  `;
}

// ---------- What pages see ----------

export interface MakingRow {
  run_id: string; show_id: string; show_title: string; kind: "standard" | "premium";
  state: "waiting" | "making"; position: number | null; waiting_for: WaitingFor | null; next_try_at: string | null; asked_at: string;
}

interface RunRow { id: string; show_id: string; title: string; status: string; resources: string | null; queued_at: string | null; next_attempt_at: string | null; started_at: string; ahead: number }

async function view(db: SqlFn, rows: RunRow[], config: MembershipConfig | null, now: Date): Promise<MakingRow[]> {
  const full = config && rows.some((r) => r.status === "queued") ? !(await freeLeftToday(db, config)) : false;
  return rows.map((r) => {
    const waiting = r.status === "queued";
    const later = waiting && r.next_attempt_at && r.next_attempt_at > now.toISOString() ? r.next_attempt_at : null;
    return {
      run_id: r.id, show_id: r.show_id, show_title: r.title, kind: r.resources === "premium" ? "premium" : "standard",
      state: waiting ? "waiting" : "making",
      position: waiting ? Number(r.ahead) + 1 : null,
      waiting_for: !waiting ? null : full ? "tomorrow" : later ? "free_ai" : "turn",
      next_try_at: !waiting ? null : full ? nextUtcDay(now) : later,
      asked_at: r.queued_at ?? r.started_at,
    };
  });
}

/** Everything of this person's that is waiting or being made, oldest first. */
export async function makingNow(db: SqlFn, userId: string, config: MembershipConfig | null, now = new Date()): Promise<MakingRow[]> {
  const rows = (await db`
    select r.id, r.show_id, s.title, r.status, r.resources, r.queued_at, r.next_attempt_at, r.started_at,
      (select count(*) from runs a where a.status = 'queued' and a.resources = 'free' and (a.queued_at, a.id) < (r.queued_at, r.id)) as ahead
    from runs r join shows s on s.id = r.show_id
    where s.user_id = ${userId} and (r.status = 'running' or (r.status = 'queued' and r.queued_at is not null))
    order by coalesce(r.queued_at, r.started_at), r.id
  `) as RunRow[];
  return view(db, rows, config, now);
}

/** One run, for the page that watches it. Null when it isn't under way. */
export async function makingRun(db: SqlFn, runId: string, config: MembershipConfig | null, now = new Date()): Promise<MakingRow | null> {
  const rows = (await db`
    select r.id, r.show_id, s.title, r.status, r.resources, r.queued_at, r.next_attempt_at, r.started_at,
      (select count(*) from runs a where a.status = 'queued' and a.resources = 'free' and (a.queued_at, a.id) < (r.queued_at, r.id)) as ahead
    from runs r join shows s on s.id = r.show_id
    where r.id = ${runId} and (r.status = 'running' or (r.status = 'queued' and r.queued_at is not null))
  `) as RunRow[];
  return (await view(db, rows, config, now))[0] ?? null;
}

/** GET /api/me/membership, apart from the plan itself. With a show, `standard`
 * is what that show has left today; without, the whole account. */
export function allowances(state: MemberState, unlimited: boolean, showId: string | null = null) {
  const { rules, usage, config } = state;
  const left = (allowed: number, used: number) => ({ allowed, used, left: Math.max(0, allowed - used) });
  const none = (used: number) => ({ allowed: null, used, left: null });
  const premium = config.premiumUnit === "minutes" ? rules.premiumMinutes : rules.premiumEpisodes;
  const all = left(standardCeiling(rules), usage.standard);
  const show = showId === null ? null : left(rules.standardPerDay, usage.standardByShow[showId] ?? 0);
  return {
    unlimited,
    standard: { ...(unlimited ? none(usage.standard) : show ? { ...show, left: Math.min(show.left, all.left) } : all), resets_at: unlimited ? null : state.dayEndsAt },
    premium: {
      open: unlimited || config.premiumOpen, unit: config.premiumUnit,
      ...(unlimited ? none(usage.premium) : left(premium, usage.premium)),
      resets_at: unlimited || premium === 0 ? null : state.month.to,
    },
    voice: {
      open: unlimited || config.voicesOpen,
      ...(unlimited ? none(usage.voice) : left(rules.voiceMinutes, usage.voice)),
      resets_at: unlimited || rules.voiceMinutes === 0 ? null : state.month.to,
    },
    shows: unlimited ? none(usage.shows) : left(rules.shows, usage.shows),
    max_minutes: unlimited ? null : rules.maxMinutes,
  };
}
