// Episodes read in cloned voices are recorded on the server, a little at a
// time, instead of in one go or by the browser.
//
// Chatterbox runs on CPU (containers/voice) at several times slower than real
// time, so a 20-minute episode takes an hour or more: far longer than one
// request, a cron run or a queue message may last (15 minutes). So the script
// is saved as a draft first, then each JOBS queue message records one short
// piece (lib/generate-episode-audio.ts keeps finished pieces in D1) and queues
// the next, until the episode is complete and published. Closing the page or
// the app doesn't stop it, and a website or app that asks for the audio just
// sees it's under way.

import { sql } from "@/lib/db";
import { enqueueJob } from "@/lib/jobs";
import { scriptReview } from "@/lib/script-review";
import { isCloneVoice } from "@/lib/voice-clones";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** Does any host of this show read in a cloned voice? */
export function showUsesClone(show: { voice_id?: string | null; hosts?: { voice: string }[] | string | null }): boolean {
  if (isCloneVoice(show.voice_id)) return true;
  let hosts = show.hosts;
  if (typeof hosts === "string") {
    try {
      hosts = JSON.parse(hosts) as { voice: string }[];
    } catch {
      hosts = [];
    }
  }
  return Array.isArray(hosts) && hosts.some((h) => isCloneVoice(h?.voice));
}

/**
 * Start recording a draft on the server. Claims the run (done or failed ->
 * running) in one statement, so only one caller starts it; anyone else
 * asking while it's under way gets false and nothing is queued twice. A script
 * that hasn't passed its checks isn't recorded.
 */
export async function startCloneRender(episodeId: string, runId: string, db: SqlFn = sql): Promise<boolean> {
  if ((await scriptReview(runId, db)) !== "passed") return false;
  const claimed = (await db`
    update runs set status = 'running',
      error = case when error like 'Held %' then error end, heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), finished_at = null
    where id = ${runId} and episode_id = ${episodeId} and status in ('done', 'failed')
      and exists (select 1 from episodes where id = ${episodeId} and status not in ('published', 'scheduled'))
    returning id
  `) as { id: string }[];
  if (!claimed[0]) return false;
  await queueStep(episodeId, runId);
  return true;
}

async function queueStep(episodeId: string, runId: string) {
  await enqueueJob({ kind: "audio", episodeId, runId }, () => cloneRenderStep(episodeId, runId));
}

/**
 * One queue message: record the next piece, then queue the one after. Stops
 * quietly if the run was cancelled, failed or already finished.
 */
export async function cloneRenderStep(episodeId: string, runId: string, db: SqlFn = sql): Promise<{ complete: boolean; stopped?: boolean }> {
  const rows = (await db`
    select r.status from runs r where r.id = ${runId} and r.episode_id = ${episodeId}
  `) as { status: string }[];
  if (rows[0]?.status !== "running") return { complete: false, stopped: true };
  const { generateEpisodeAudio } = await import("@/lib/generate-episode-audio");
  // A failure marks the run failed (generateEpisodeAudio) and stops here;
  // pressing "Make audio" again picks up from the last finished piece.
  const result = await generateEpisodeAudio(episodeId, runId);
  if (!result.complete) await queueStep(episodeId, runId);
  return result;
}
