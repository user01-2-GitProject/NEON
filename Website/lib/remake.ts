// An episode that fails its checks is made again from scratch.
//
// jimmy, Dec 29: the fact check "can attempt a 'fix' once or twice but if it
// still fails we need a remake. missing entirely is not a functioning system".
// The fact-check crew makes the fixes (lib/council-runner.ts). When the script
// still doesn't pass, or the check never gave an answer, this queues a new try:
// new look-ups, a new script, the same checks. Nothing airs without passing.
//
// A new try is a run and an episode of its own. The draft that failed stays with
// its notes, and only gives up its slot. The run has no scheduled_for (one run per slot holds that), and its
// attempt_count says which remake it is. No other run has both.
import { sql } from "@/lib/db";
import { enqueueJob, type Job, type Lane } from "@/lib/jobs";
import { checkGeneration, showSubject } from "@/lib/limits";
import { scriptReview } from "@/lib/script-review";
import { resolveLlmConfig } from "@/lib/settings";
import { captureServerException } from "@/sentry.server.config";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** New tries after the first. One takes about 10 minutes and news starts about
 * two hours before air, so all of them fit. */
export const MAX_REMAKES = 3;
/** A slot this long gone isn't filled any more. Late beats missing until then. */
export const LATE_HOURS = 3;
/** A provider that just failed gets a moment. */
const BROKE_OFF_WAIT_SECONDS = 240;
const MAX_NOTES = 10;

interface Try {
  id: string;
  show_id: string;
  episode_id: string | null;
  status: string;
  error: string | null;
  attempt_count: number;
  scheduled_for: string | null;
  fact_check: { agent_notes?: { message?: string }[]; dismissed?: { flag?: { message?: string }; flagger_agrees?: boolean }[] } | null;
  episode_status: string | null;
  audio_url: string | null;
  narration_mode: string | null;
}

interface NextTry {
  showId: string;
  slot: string | null;
  /** 1 for the first remake. */
  number: number;
  /** What stopped the last try, for the writer. */
  avoid: string[];
  /** The last try broke off, so the next one waits a little. */
  brokeOff: boolean;
}

/** What the checks said about a try, so the next one doesn't repeat it. */
function stoppedBy(run: Try): string[] {
  const fc = run.fact_check;
  const notes = [
    ...(fc?.agent_notes ?? []).map((n) => n.message),
    ...(fc?.dismissed ?? []).filter((d) => d.flagger_agrees === false).map((d) => d.flag?.message),
    ...(run.error?.startsWith("Held ") ? [run.error] : []),
  ];
  return notes.flatMap((n) => (typeof n === "string" && n.trim() ? [n.replace(/\s+/g, " ").trim().slice(0, 300)] : [])).slice(0, MAX_NOTES);
}

/**
 * The try that should follow this run, or null when it passed, is still going
 * or was cancelled. Its number can be past MAX_REMAKES. Call it once the run's checks have
 * ended: a check with no answer by then counts as a fail. `slot` is the air time
 * a remake is for (its own row doesn't hold it).
 */
async function nextTry(runId: string, slot: string | null, db: SqlFn): Promise<NextTry | null> {
  const rows = (await db`
    select r.id, r.show_id, r.episode_id, r.status, r.error, r.attempt_count, r.scheduled_for, r.fact_check,
           e.status as episode_status, e.audio_url, s.narration_mode
    from runs r join shows s on s.id = r.show_id left join episodes e on e.id = r.episode_id
    where r.id = ${runId}
  `) as Try[];
  const run = rows[0];
  if (!run || run.narration_mode === "external") return null;
  // A scheduled run counts its own retries in attempt_count; it is no remake.
  const remakes = run.scheduled_for ? 0 : Number(run.attempt_count ?? 0);
  if (run.episode_id) {
    if (!["done", "failed"].includes(run.status) || run.episode_status !== "draft" || run.audio_url) return null;
    if ((await scriptReview(run.id, db)) === "passed") return null;
  } else if (run.status !== "failed" || !remakes) {
    // Broke off before there was a script. The dispatch retries a scheduled
    // run, and a person sees the reason on a run they pressed.
    return null;
  }
  return { showId: run.show_id, slot: run.scheduled_for ?? slot, number: remakes + 1, avoid: stoppedBy(run), brokeOff: !run.episode_id };
}

/** Will this run, whose checks have ended, be made again? */
export async function remakeFollows(runId: string, db: SqlFn = sql): Promise<boolean> {
  const next = await nextTry(runId, null, db);
  return next !== null && next.number <= MAX_REMAKES;
}

/** Claim and queue a new try. Null when the show is already making one, or its
 * slot has been filled or is long gone. */
async function startTry(next: NextTry, db: SqlFn, lane?: Lane): Promise<string | null> {
  // The checks need this key, so without it every try would fail the same way.
  if (!(await resolveLlmConfig()).openRouterApiKey) return null;
  // A remake is not one more episode for a member (getUsage), but it does cost.
  const allowed = await checkGeneration(db, await showSubject(db, next.showId));
  if (!allowed.allowed && allowed.limit === "cost") return null;
  const claimed = (await db`
    insert into runs (show_id, status, attempt_count, heartbeat_at)
    select ${next.showId}, 'running', ${next.number}, strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where not exists (
      select 1 from runs where show_id = ${next.showId} and status = 'running' and scheduled_for is null
    )
    and (${next.slot} is null or (
      ${next.slot} > strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${LATE_HOURS} hours`})
      and exists (select 1 from shows where id = ${next.showId} and is_active = true)
      and not exists (
        select 1 from episodes where show_id = ${next.showId} and scheduled_for = ${next.slot}
          and (status in ('scheduled', 'published') or audio_url is not null)
      )
    ))
    returning id
  `) as { id: string }[];
  const runId = claimed[0]?.id;
  if (!runId) return null;
  const remake = { avoid: next.avoid };
  const job: Job = next.slot
    ? { kind: "generate", runId, args: [next.showId, undefined, { id: runId, scheduledFor: next.slot }, undefined, undefined, remake], lane }
    : { kind: "generate", runId, args: [next.showId, "external", undefined, undefined, runId, remake], finishAudio: true, lane };
  console.warn(`[remake] show ${next.showId}: remake ${next.number} of ${MAX_REMAKES}${next.slot ? ` for ${next.slot}` : ""}`);
  await enqueueJob(job, async () => (await import("@/lib/run-job")).runJob(job), next.brokeOff ? BROKE_OFF_WAIT_SECONDS : 0);
  return runId;
}

/** Make this run's episode again if its checks stopped it. Returns the new
 * run's id. Never throws: the script that failed is already saved. */
export async function remakeIfHeld(runId: string, slot: string | null = null, db: SqlFn = sql, lane?: Lane): Promise<string | null> {
  try {
    const next = await nextTry(runId, slot, db);
    if (!next) return null;
    if (next.number > MAX_REMAKES) {
      // Somebody has to know: this episode won't come out by itself.
      console.error(`[remake] show ${next.showId}: still stopped after ${MAX_REMAKES} remakes`);
      captureServerException(new Error("Episode still stopped after every remake"), "remakes used up");
      return null;
    }
    return await startTry(next, db, lane);
  } catch (err) {
    console.error(`[remake] run ${runId}: ${err instanceof Error ? err.message : String(err)}`);
    captureServerException(err, "remake");
    return null;
  }
}

/**
 * Hourly safety net: a scheduled slot whose last try was stopped, with nothing
 * else under way. It covers a remake whose worker died, or one that had to wait
 * for another episode of the show. A slot is left alone once the show put
 * something out by hand after its first try.
 */
export async function remakeMissedSlots(db: SqlFn = sql): Promise<number> {
  const slots = (await db`
    select r.scheduled_for as slot, (
        select t.id from runs t left join episodes te on te.id = t.episode_id
        where t.show_id = r.show_id and (t.id = r.id or (
          t.scheduled_for is null and t.attempt_count > 0 and t.started_at > r.started_at
          and (t.episode_id is null or te.scheduled_for = r.scheduled_for)
        ))
        order by t.started_at desc, t.id desc limit 1
      ) as last_id
    from runs r
    where r.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${LATE_HOURS} hours`})
      and r.status = 'done' and r.episode_id is not null
      and not exists (
        select 1 from episodes e where e.show_id = r.show_id
          and ((e.scheduled_for = r.scheduled_for and (e.status in ('scheduled', 'published') or e.audio_url is not null))
            or (e.scheduled_for is null and e.published_at > r.started_at))
      )
  `) as { slot: string; last_id: string }[];
  let started = 0;
  for (const { slot, last_id } of slots) {
    // Not while its checks may still be going: they get 20 minutes.
    const ended = (await db`
      select 1 as ok from runs where id = ${last_id}
        and coalesce(finished_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now','-20 minutes')
    `) as { ok: number }[];
    if (ended[0] && (await remakeFollows(last_id, db)) && (await remakeIfHeld(last_id, slot, db))) started++;
  }
  return started;
}

/** For an open page: the new try that replaced a held run, or whether one is
 * about to start (the checks save their answer a moment before it does). */
export async function remakeOf(runId: string, db: SqlFn = sql): Promise<{ runId: string | null; expected: boolean }> {
  const rows = (await db`
    select n.id as next_id, r.scheduled_for, r.attempt_count, s.narration_mode,
           coalesce(r.finished_at, r.started_at) > strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') as recent
    from runs r join shows s on s.id = r.show_id
    left join runs n on n.id = (
      select t.id from runs t where t.show_id = r.show_id and t.scheduled_for is null and t.started_at > r.started_at
        and t.attempt_count = case when r.scheduled_for is null then r.attempt_count else 0 end + 1
      order by t.started_at limit 1
    )
    where r.id = ${runId}
  `) as { next_id: string | null; scheduled_for: string | null; attempt_count: number; narration_mode: string | null; recent: number | boolean }[];
  const row = rows[0];
  if (!row) return { runId: null, expected: false };
  const remakes = row.scheduled_for ? 0 : Number(row.attempt_count ?? 0);
  return { runId: row.next_id, expected: Boolean(row.recent) && remakes < MAX_REMAKES && row.narration_mode !== "external" };
}
