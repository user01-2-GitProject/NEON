import { sql } from "@/lib/db";
import { generateEpisodeAudio } from "@/lib/generate-episode-audio";
import { scriptReview } from "@/lib/script-review";
import { clearAudioLease, renewAudioLease } from "@/lib/audio-lease";

// Makes an episode's audio from start to finish on the server, so a phone that
// locks or a page that reloads can't leave a script without audio. It runs
// the same one-chunk-at-a-time generateEpisodeAudio the page used to loop,
// which saves each finished chunk, so a retry never pays twice for a chunk.

const MAX_STEPS = 200; // chunks per episode, with room for the odd extra call
const MAX_FAILURES_IN_A_ROW = 3;

export type FinishResult = "done" | "failed" | "skipped";

export interface FinishDeps {
  generate: (episodeId: string, runId: string) => Promise<{ complete: boolean }>;
}

export async function finishEpisodeAudio(
  runId: string,
  deps: FinishDeps = { generate: generateEpisodeAudio },
): Promise<FinishResult> {
  const rows = (await sql`
    select r.episode_id as episode_id, r.status as run_status, e.status as episode_status
    from runs r join episodes e on e.id = r.episode_id
    where r.id = ${runId}
  `) as { episode_id: string; run_status: string; episode_status: string }[];
  const run = rows[0];
  if (!run) return "skipped";
  if (run.run_status === "done" && (run.episode_status === "published" || run.episode_status === "scheduled")) return "done";

  // No audio until the script is correct.
  if ((await scriptReview(runId)) !== "passed") {
    await clearAudioLease(runId);
    return "skipped";
  }

  // The script step leaves the run "done"; audio work needs it "running".
  // A "Held ..." note stays: generateEpisodeAudio reads it to keep the episode
  // a draft, so clearing it here would publish an episode a check had held.
  const claim = async () => {
    await sql`
      update runs set status = 'running', error = case when error like 'Held %' then error end,
        heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), finished_at = null
      where id = ${runId} and episode_id = ${run.episode_id} and status in ('done', 'failed')
    `;
  };

  try {
    await claim();
    let failures = 0;
    for (let step = 0; step < MAX_STEPS; step++) {
      await renewAudioLease(runId);
      try {
        const result = await deps.generate(run.episode_id, runId);
        failures = 0;
        if (result.complete) return "done";
      } catch (err) {
        failures += 1;
        console.error(
          `[audio] run ${runId} chunk failed (${failures}/${MAX_FAILURES_IN_A_ROW}): ${err instanceof Error ? err.message : String(err)}`,
        );
        if (failures >= MAX_FAILURES_IN_A_ROW) return "failed";
        // generateEpisodeAudio marks the run failed when it throws; put it back
        // so the next try can continue from the chunks already saved.
        await claim();
      }
    }
    await sql`
      update runs set status = 'failed', error = 'The audio took too many steps to finish.',
        finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId} and status = 'running'
    `;
    return "failed";
  } finally {
    await clearAudioLease(runId);
  }
}
