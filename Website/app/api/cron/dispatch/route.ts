import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { generateEpisode, MAX_SCHEDULED_ATTEMPTS } from "@/lib/generate";
import { decideScheduledBatch, skipScheduledRun } from "@/lib/limits";
import { SCHEDULED_CADENCES, advanceShowSlot, firstSlot } from "@/lib/cadence";
import { reapStuckRuns } from "@/lib/reap-runs";
import { resumeRecordings } from "@/lib/clone-render";
import { purgeExpiredSignInCodes } from "@/lib/app-sign-in";
import { sweepLapsedPlans } from "@/lib/entitlements";
import { checkFreeModels } from "@/lib/free-models-check";
import { checkStorySearch } from "@/lib/story-search-check";
import { sendOwedKeyAlert } from "@/lib/openrouter-alert";
import { expireStaleEpisodes } from "@/lib/expire-episodes";
import { skipFinishedSlots } from "@/lib/finished-slots";
import { getStorage } from "@/lib/storage";
import { readAgain } from "@/lib/voice-donation-again";
import { tendDonations } from "@/lib/voice-donation";
import { captureServerException } from "@/sentry.server.config";
import { AHEAD_MAX_HOURS, shouldStartEpisode, type UpcomingShow } from "@/lib/make-ahead";
import { PUBLISH_DUE_SQL } from "@/lib/publish-due";
import { LIVE_END_DUE_SQL, LIVE_START_DUE_SQL } from "@/lib/live-due";

export const runtime = "nodejs";
export const maxDuration = 300;

const DISPATCH_LIMIT = 10;

interface ScheduledRun {
  id: string;
  show_id: string;
  scheduled_for: string;
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }

  await reapStuckRuns();
  await purgeExpiredSignInCodes(sql).catch(() => {});
  await sweepLapsedPlans(sql).catch(() => {});
  await Promise.all([
    checkFreeModels().catch((err) => captureServerException(err, "free models check")),
    checkStorySearch().catch((err) => captureServerException(err, "story search check")),
    tendDonations(sql, getStorage()).catch((err) => captureServerException(err, "donated voices"))
      .then(readAgain).catch((err) => captureServerException(err, "donated voices, reading again")),
  ]);
  await expireStaleEpisodes(sql).catch((err) => captureServerException(err, "expire stale episodes"));

  // A worker can die mid-run. Release abandoned claims after a safe buffer.
  // "Abandoned" means no sign of life for 15 minutes, not 10 minutes since
  // the run started: a cloned-voice episode records one piece per queue
  // message (up to 15 minutes each) and marks heartbeat_at after every piece,
  // so a long recording that's still going must not be failed and restarted.
  // Between pieces it may also wait its turn behind another episode: 30 minutes.
  const stale = (await sql`
    update runs set
      status = 'failed',
      error = 'Generation attempt timed out',
      finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      next_attempt_at = case
        when attempt_count < ${MAX_SCHEDULED_ATTEMPTS} then strftime('%Y-%m-%dT%H:%M:%fZ','now')
        else null
      end
    where status = 'running'
      and scheduled_for is not null
      and coalesce(heartbeat_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now',
        case when tts_provider = 'queued' then '-30 minutes' else '-15 minutes' end)
    returning show_id, scheduled_for, attempt_count
  `) as { show_id: string; scheduled_for: string; attempt_count: number }[];
  for (const run of stale) {
    // Same gap as the manual-run reaper: a worker that died mid-run leaves
    // no throw for the settled loop below to catch, so report the timeout
    // here or the failure is invisible in Sentry. The show and slot
    // identify the run in the log line and the runs row.
    console.error(`[dispatch] scheduled run for show ${run.show_id} at ${run.scheduled_for} timed out (no progress)`);
    captureServerException(new Error("Generation attempt timed out"), "stale scheduled run");
    if (run.attempt_count >= MAX_SCHEDULED_ATTEMPTS) await advanceShowSlot(sql, run.show_id, run.scheduled_for);
  }

  await resumeRecordings().catch((err) => captureServerException(err, "resume recordings"));

  // Shows without a slot yet (older shows, or ones just switched on) get their first future slot.
  const unscheduled = (await sql`
    select id, cadence, schedule_time, timezone, air_days from shows
    where next_run_at is null and is_active = true and cadence in (select value from json_each(${SCHEDULED_CADENCES}))
  `) as { id: string; cadence: string; schedule_time: string; timezone: string; air_days: number[] | null }[];
  for (const show of unscheduled) {
    const slot = firstSlot(show.cadence, show.schedule_time, show.timezone, new Date(), show.air_days);
    if (!slot) continue;
    await sql`update shows set next_run_at = ${slot.toISOString()} where id = ${show.id} and next_run_at is null`;
  }

  // A show still on a slot whose episode is already made would never get
  // another run (the slot's run is finished and can't be made twice).
  await skipFinishedSlots(sql).catch((err) => captureServerException(err, "skip finished slots"));

  // Episodes made ahead whose slot has come go out now (worker.ts also does
  // this every minute, so they come out on the minute).
  await sql.query(PUBLISH_DUE_SQL).catch((err) => captureServerException(err, "publish due episodes"));
  await sql.query(LIVE_END_DUE_SQL).catch((err) => captureServerException(err, "end due lives"));
  await sql.query(LIVE_START_DUE_SQL).catch((err) => captureServerException(err, "start due lives"));

  // Which shows start their next episode now (lib/make-ahead.ts): fresh shows
  // in the hour before air, the rest ahead of time at their own quiet hour.
  const upcoming = (await sql`
    select id, title, style_guide, genres, next_run_at from shows
    where is_active = true
      and cadence in (select value from json_each(${SCHEDULED_CADENCES}))
      and next_run_at is not null
      and next_run_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${AHEAD_MAX_HOURS} hours`})
  `) as UpcomingShow[];
  const now = new Date();
  const starting = upcoming.filter((show) => shouldStartEpisode(show, now)).map((show) => show.id);

  // The partial unique index makes this an atomic one-run claim per show and slot.
  if (starting.length) {
    await sql`
      insert into runs (show_id, status, scheduled_for, next_attempt_at)
      select id, 'queued', next_run_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')
      from shows
      where id in (select value from json_each(${starting}))
        and is_active = true
        and next_run_at is not null
      on conflict do nothing
    `;
  }

  // D1 runs statements one at a time, so this single UPDATE is an atomic claim.
  const claimed = (await sql`
    update runs set
      status = 'running',
      attempt_count = attempt_count + 1,
      error = null,
      next_attempt_at = null,
      started_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'),
      finished_at = null
    where id in (
      select runs.id
      from runs
      join shows on shows.id = runs.show_id
      where (runs.status = 'failed' or (runs.status = 'queued' and runs.queued_at is null)) -- a member's is in line (lib/free-queue.ts)
        and runs.scheduled_for is not null
        and runs.attempt_count < ${MAX_SCHEDULED_ATTEMPTS}
        and coalesce(runs.next_attempt_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
        and shows.is_active = true
        and shows.cadence in (select value from json_each(${SCHEDULED_CADENCES}))
        and shows.next_run_at = runs.scheduled_for
      order by runs.scheduled_for
      limit ${DISPATCH_LIMIT}
    )
    returning id, show_id, scheduled_for
  `) as ScheduledRun[];

  // Cost guardrail: runs whose show owner is over the monthly cap are recorded as
  // skipped (with the reason) and the show moves to its next slot.
  const plan = await decideScheduledBatch(sql, claimed);
  for (const skip of plan.skipped) {
    await skipScheduledRun(sql, skip.runId, skip.reason);
  }
  const allowed = new Set(plan.allowed);

  const settled = await Promise.allSettled(
    claimed
      .filter((run) => allowed.has(run.id))
      .map((run) =>
        generateEpisode(run.show_id, undefined, {
          id: run.id,
          scheduledFor: run.scheduled_for,
        }),
      ),
  );

  // A rejected run is only counted in the response, which nothing keeps:
  // report each failure so a broken scheduled generation is alertable in
  // Sentry instead of living only in its runs row. The context stays fixed -
  // a per-run tag value would explode Sentry tag cardinality; the run id is
  // in the runs row and the log line.
  for (const result of settled) {
    if (result.status === "rejected") captureServerException(result.reason, "scheduled generation");
  }

  // Last, so a slow mail never holds up a show.
  await sendOwedKeyAlert();

  return NextResponse.json({
    dispatched: claimed.length,
    skipped: plan.skipped.length,
    done: settled.filter((result) => result.status === "fulfilled").length,
    failed: settled.filter((result) => result.status === "rejected").length,
  });
}
