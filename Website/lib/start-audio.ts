import { sql } from "@/lib/db";
import { renewAudioLease } from "@/lib/audio-lease";
import { showUsesClone, startCloneRender } from "@/lib/clone-render";
import { enqueueJob, type Job } from "@/lib/jobs";
import { scriptReview } from "@/lib/script-review";

/** Read a saved script aloud on the server, if it passed its checks and has no
 * audio yet, unless the owner records this show themselves. The audio step publishes the episode (or waits for its slot). */
export async function startAudio(episodeId: string, runId: string): Promise<boolean> {
  const rows = (await sql`
    select e.audio_url, s.narration_mode, s.voice_id, s.hosts from episodes e join shows s on s.id = e.show_id where e.id = ${episodeId}
  `) as { audio_url: string | null; narration_mode: string | null; voice_id: string | null; hosts: { voice: string }[] | null }[];
  if (!rows[0] || rows[0].audio_url || rows[0].narration_mode === "external" || (await scriptReview(runId)) !== "passed") return false;
  if (showUsesClone(rows[0])) return startCloneRender(episodeId, runId);
  // An open page waits for the server instead of voicing its own copy.
  await renewAudioLease(runId);
  const job: Job = { kind: "audio", runId };
  await enqueueJob(job, async () => (await import("@/lib/run-job")).runJob(job));
  return true;
}
