import { sql } from "@/lib/db";
import { generateEpisode } from "@/lib/generate";
import { cloneRenderStep, startCloneRender } from "@/lib/clone-render";
import { enqueueJob, type Job, type Lane } from "@/lib/jobs";
import { narrateEpisode } from "@/lib/narrate-episode";
import { pumpFreeQueue, startWith } from "@/lib/free-queue";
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
  const [showId, mode, scheduledRun, target, existingRunId] = job.args as Parameters<typeof generateEpisode>;
  // Queues can deliver a message twice: a script that is there, or was cancelled, isn't written again.
  const [written] = target ? [] : ((await sql`select 1 as yes from runs where id = ${job.runId} and (status <> 'running' or episode_id is not null)`) as { yes: number }[]);
  if (!written) await runGenerationInBackground(job.runId, () => generateEpisode(showId, mode, scheduledRun, target, existingRunId));
  if (job.finishAudio) await startRecording(job.runId, job.lane);
  // The writer is free again: the next episode in line can start.
  await pumpFreeQueue(sql, startWith(enqueueJob, runJob)).catch((err) => captureServerException(err, "free queue"));
}

/** The next step of a recording NEON's machines handed back (lib/machine-jobs.ts),
 * where there is no queue to send it through. Never throws. */
export async function carryOn(job: Job): Promise<void> {
  if (job.kind !== "audio" || !job.episodeId) return runJob(job);
  try {
    await cloneRenderStep(job.episodeId, job.runId, undefined, { lane: job.lane });
  } catch (err) {
    // The run is marked failed with the reason.
    console.error(`[audio] ${job.episodeId}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Records the draft a finished script step left, if there is one. */
async function startRecording(runId: string, lane?: Lane): Promise<void> {
  const rows = (await sql`
    select episode_id from runs where id = ${runId} and status in ('done', 'failed') and episode_id is not null
  `) as { episode_id: string }[];
  if (rows[0]) await startCloneRender(rows[0].episode_id, runId, sql, lane);
}
