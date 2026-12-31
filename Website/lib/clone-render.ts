// Every episode's audio is recorded on the server, a piece at a time.
//
// The script is saved as a draft first. Then each queue message records one
// piece (lib/episode-pieces.ts keeps the finished ones) and queues the next,
// until the episode is complete and published. So a long episode never meets
// the 15 minutes one message may run, two episodes take turns, and closing the
// page or the app doesn't stop anything. It began with cloned voices, which
// take an hour or more for a 20-minute episode.

import { sql } from "@/lib/db";
import { enqueueJob, type Lane } from "@/lib/jobs";
import { retryWait } from "@/lib/retry-wait";
import { scriptReview } from "@/lib/script-review";
import { VoiceCreditError } from "@/lib/voice-credit";
import { isCloneVoice } from "@/lib/voice-clones";
import { captureServerException } from "@/sentry.server.config";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** Does any host of this show read in a voice that takes longer than a request
 * may: a cloned one, or one of NEON's machines'? */
export function showUsesClone(show: { voice_id?: string | null; hosts?: { voice: string }[] | string | null }): boolean {
  const slow = (voice?: string | null) => isCloneVoice(voice) || /^\s*pocket:/i.test(voice ?? "");
  if (slow(show.voice_id)) return true;
  let hosts = show.hosts;
  if (typeof hosts === "string") {
    try {
      hosts = JSON.parse(hosts) as { voice: string }[];
    } catch {
      hosts = [];
    }
  }
  return Array.isArray(hosts) && hosts.some((h) => slow(h?.voice));
}

/**
 * Start recording a draft on the server. Claims the run (done or failed ->
 * running) in one statement, so only one caller starts it; anyone else
 * asking while it's under way gets false and nothing is queued twice. A script
 * that hasn't passed its checks isn't recorded.
 */
export async function startCloneRender(episodeId: string, runId: string, db: SqlFn = sql, lane?: Lane): Promise<boolean> {
  if ((await scriptReview(runId, db)) !== "passed") return false;
  const claimed = (await db`
    update runs set status = 'running', tts_provider = 'queued',
      error = case when error like 'Held %' then error end, heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), finished_at = null
    where id = ${runId} and episode_id = ${episodeId} and status in ('done', 'failed')
      and exists (select 1 from episodes where id = ${episodeId} and status not in ('published', 'scheduled'))
    returning id
  `) as { id: string }[];
  if (!claimed[0]) return false;
  await queueStep(episodeId, runId, { lane });
  return true;
}

type Step = { lane?: Lane; tries?: number; seen?: string };

/** Longer than one queue message may run (15 minutes). */
const RECORDER_MINUTES = 16;
/** How long a second message about the same recording waits before it looks again. */
const LOOK_AGAIN_SECONDS = 300;

async function queueStep(episodeId: string, runId: string, step: Step, waitSeconds = 0) {
  await enqueueJob(
    { kind: "audio", episodeId, runId, ...step },
    () => cloneRenderStep(episodeId, runId, sql, step),
    waitSeconds,
  );
}

/**
 * One queue message: record the next piece, then queue the one after. Stops
 * quietly if the run was cancelled, failed or already finished.
 */
export async function cloneRenderStep(
  episodeId: string,
  runId: string,
  db: SqlFn = sql,
  { lane, tries = 0, seen }: Step = {},
): Promise<{ complete: boolean; stopped?: boolean }> {
  const rows = (await db`
    select r.status, r.heartbeat_at from runs r where r.id = ${runId} and r.episode_id = ${episodeId}
  `) as { status: string; heartbeat_at: string | null }[];
  const run = rows[0];
  if (run?.status !== "running") return { complete: false, stopped: true };
  // It waited for another message, which has got further since: that one goes on.
  const beat = run.heartbeat_at ?? "";
  if (seen !== undefined && seen !== beat) return { complete: false, stopped: true };

  // One message at a time, or the voice service is paid twice for one piece.
  const me = crypto.randomUUID();
  const mine = (await db`
    update runs set recorder = ${me}, recorder_until = strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`+${RECORDER_MINUTES} minutes`})
    where id = ${runId} and status = 'running' and (recorder is null or recorder_until < strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    returning id
  `) as unknown[];
  if (!mine.length) {
    // The other one may have died half way: look again later.
    await queueStep(episodeId, runId, { lane, tries, seen: beat }, LOOK_AGAIN_SECONDS);
    return { complete: false, stopped: true };
  }
  const letGo = () => db`update runs set recorder = null, recorder_until = null where id = ${runId} and recorder = ${me}`;
  const { generateEpisodeAudio } = await import("@/lib/generate-episode-audio");
  try {
    const result = await generateEpisodeAudio(episodeId, runId, lane);
    await letGo();
    // Waiting for a machine: its last piece queues the next step.
    if (!result.complete && !result.waiting) await queueStep(episodeId, runId, { lane });
    return result;
  } catch (err) {
    await letGo();
    const reason = err instanceof Error ? err.message : String(err);
    const wait = retryWait(tries + 1, err);
    if (wait) {
      console.warn(`[audio] run ${runId}: a piece failed (try ${tries + 1}), trying again in ${wait}s: ${reason}`);
      // Still at work: without this the stuck-run check could stop it mid-wait.
      await db`update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${runId} and status = 'running'`;
      await queueStep(episodeId, runId, { lane, tries: tries + 1 }, wait);
      return { complete: false };
    }
    // Finished pieces are kept: starting again carries on from them.
    await db`
      update runs set status = 'failed',
        error = case when error like 'Held %' then error else ${reason} end, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId} and status = 'running'
    `;
    // Credit that ran out is the member's to see, not a fault.
    if (!(err instanceof VoiceCreditError)) captureServerException(err, "background audio");
    throw err;
  }
}

const RESUME_LIMIT = 5;

/** Hourly: carry on with scheduled episodes whose recording stopped in the
 * last day, for example because the voice service was down. */
export async function resumeRecordings(db: SqlFn = sql): Promise<number> {
  const stopped = (await db`
    update runs set attempt_count = attempt_count + 1
    where id in (
      select r.id from runs r join episodes e on e.id = r.episode_id
      where r.status = 'failed' and r.tts_provider = 'queued' and e.status = 'draft' and e.audio_url is null
        and r.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 days') and r.attempt_count < ${RESUME_LIMIT}
    )
    returning id, episode_id
  `) as { id: string; episode_id: string }[];
  for (const run of stopped) await startCloneRender(run.episode_id, run.id, db);
  return stopped.length;
}
