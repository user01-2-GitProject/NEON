import { sql } from "@/lib/db";
import { generateEpisode } from "@/lib/generate";
import { startCloneRender } from "@/lib/clone-render";
import type { Job, Lane } from "@/lib/jobs";
import { narrateEpisode } from "@/lib/narrate-episode";
import { remakeIfHeld } from "@/lib/remake";
import { runGenerationInBackground } from "@/lib/run-generation";
import { captureServerException } from "@/sentry.server.config";

// Runs one queued job. Used by the queue consumer (/api/cron/job) and by the
// no-queue fallback. It never throws: a job that failed has already marked its
// run failed, and answering the queue with an error would only replay paid
// work. (The recording keeps its finished pieces, so a person can still
// resume it from the show page.)
export async function runJob(job: Job): Promise<void> {
  if (job.kind === "audio") {
    try {
      await startRecording(job.runId, job.lane);
    } catch (err) {
      console.error(`[audio] run ${job.runId} failed: ${err instanceof Error ? err.message : String(err)}`);
      captureServerException(err, "background audio");
    }
    return;
  }

  if (job.kind === "narrate") {
    await narrateEpisode(job.episodeId, job.redo === true, { lane: job.lane, tries: job.tries, ...(job.correction ? { correction: job.correction } : {}) });
    return;
  }

  if (job.kind !== "generate") return; // live-channel runs in /api/cron/job
  const [showId, mode, scheduledRun, target, existingRunId, remake] = job.args as Parameters<typeof generateEpisode>;
  await runGenerationInBackground(job.runId, () => generateEpisode(showId, mode, scheduledRun, target, existingRunId, remake));
  if (job.finishAudio) await startRecording(job.runId, job.lane);
  // Stopped by its checks: make it again (never a rewrite of an episode that's already there).
  if (!target) await remakeIfHeld(job.runId, scheduledRun?.scheduledFor ?? null, sql, job.lane);
}

/** Records the draft a finished script step left, if there is one. */
async function startRecording(runId: string, lane?: Lane): Promise<void> {
  const rows = (await sql`
    select episode_id from runs where id = ${runId} and status in ('done', 'failed') and episode_id is not null
  `) as { episode_id: string }[];
  if (rows[0]) await startCloneRender(rows[0].episode_id, runId, sql, lane);
}
