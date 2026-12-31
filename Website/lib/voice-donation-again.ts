// Episodes that were made ahead in a donated voice, which was then paused or
// taken back: they are read again, by a stand-in, in time for their slot.
import { sql } from "@/lib/db";
import { enqueueJob } from "@/lib/jobs";
import { claimNarrate, narrateEpisode } from "@/lib/narrate-episode";

export async function readAgain(): Promise<void> {
  const rows = (await sql`
    select id from episodes where status = 'draft' and audio_url is null and json_extract(voices, '$.again') = 1 and json_extract(voices, '$.wipe') is null
      -- One with a correction waits for a person anyway.
      and pending_correction is null
      -- One that just failed gets ten minutes' rest.
      and not exists (select 1 from app_settings where key = 'narrate_job:' || episodes.id and value like 'failed:%' and updated_at > strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes'))
      and scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 day') limit 20
  `) as { id: string }[];
  for (const { id } of rows) {
    if (await claimNarrate(id)) await enqueueJob({ kind: "narrate", episodeId: id, redo: false }, () => narrateEpisode(id, false));
  }
}
