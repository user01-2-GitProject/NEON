import { sql } from "@/lib/db";
import { startCloneRender } from "@/lib/clone-render";

/** Read a saved script aloud on the server, if it passed its checks and has no
 * audio yet, unless the owner records this show themselves. The audio step publishes the episode (or waits for its slot). */
export async function startAudio(episodeId: string, runId: string): Promise<boolean> {
  const rows = (await sql`
    select e.audio_url, s.narration_mode from episodes e join shows s on s.id = e.show_id where e.id = ${episodeId}
  `) as { audio_url: string | null; narration_mode: string | null }[];
  if (!rows[0] || rows[0].audio_url || rows[0].narration_mode === "external") return false;
  return startCloneRender(episodeId, runId);
}
