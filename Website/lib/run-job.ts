import { sql } from "@/lib/db";
import { generateEpisode } from "@/lib/generate";
import { renewAudioLease } from "@/lib/audio-lease";
import { finishEpisodeAudio } from "@/lib/finish-episode-audio";
import { enqueueJob, type Job } from "@/lib/jobs";
import { narrateEpisode } from "@/lib/narrate-episode";
import { runGenerationInBackground } from "@/lib/run-generation";
import { captureServerException } from "@/sentry.server.config";

// Runs one queued job. Used by the queue consumer (/api/cron/job) and by the
// no-queue fallback. It never throws: a job that failed has already marked its
// run failed, and answering the queue with an error would only replay paid
// work. (The audio step keeps its finished chunks, so a person can still
// resume it from the show page.)
export async function runJob(job: Job): Promise<void> {
  if (job.kind === "audio") {
    try {
      await finishEpisodeAudio(job.runId);
    } catch (err) {
      console.error(`[audio] run ${job.runId} failed: ${err instanceof Error ? err.message : String(err)}`);
      captureServerException(err, "background audio");
    }
    return;
  }

  if (job.kind === "narrate") {
    await narrateEpisode(job.episodeId, job.redo === true);
    return;
  }

  if (job.kind !== "generate") return; // live-channel runs in /api/cron/job
  const [showId, mode, scheduledRun, target, existingRunId] = job.args as Parameters<typeof generateEpisode>;
  await runGenerationInBackground(job.runId, () => generateEpisode(showId, mode, scheduledRun, target, existingRunId));
  if (!job.finishAudio) return;

  // Only hand off to the audio step when the script step produced a draft.
  const rows = (await sql`
    select episode_id from runs where id = ${job.runId} and status = 'done' and episode_id is not null
  `) as { episode_id: string | null }[];
  if (!rows[0]?.episode_id) return;
  // Claim the audio right away so a page that is still polling waits for the
  // server instead of starting its own copy while this job is in the queue.
  await renewAudioLease(job.runId);
  const audioJob: Job = { kind: "audio", runId: job.runId };
  await enqueueJob(audioJob, () => runJob(audioJob));
}
