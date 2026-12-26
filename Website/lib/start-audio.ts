import { sql } from "@/lib/db";
import { startCloneRender } from "@/lib/clone-render";

/** Read a saved script aloud on the server, if it passed its checks and has no
 * audio yet, unless the owner records this show themselves. The audio step publishes the episode (or waits for its slot). */
export async function startAudio(episodeId: string, runId: string): Promise<boolean> {
  const rows = (await sql`
    select e.audio_url, e.pending_correction, s.narration_mode from episodes e join shows s on s.id = e.show_id where e.id = ${episodeId}
  `) as { audio_url: string | null; pending_correction: string | null; narration_mode: string | null }[];
  if (!rows[0] || rows[0].narration_mode === "external") return false;
  if (rows[0].audio_url && rows[0].pending_correction) {
    const { loadNarrateEpisode, correctionApproved, claimNarrate, narrateEpisode } = await import("@/lib/narrate-episode");
    const { enqueueJob } = await import("@/lib/jobs");
    const ep = await loadNarrateEpisode(episodeId);
    if (!ep || !correctionApproved(ep) || !(await claimNarrate(episodeId))) return false;
    const correction = ep.pending_correction!;
    await enqueueJob({ kind: "narrate", episodeId, redo: true, correction }, () => narrateEpisode(episodeId, true, { correction }));
    return true;
  }
  if (rows[0].audio_url) return false;
  return startCloneRender(episodeId, runId);
}
