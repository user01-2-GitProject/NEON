// Episodes of "about today" shows (daily news, sports, markets) go stale fast,
// so they're deleted 48 hours after they air, audio included. An owner can pin
// one with "Keep forever" (episodes.keep). Each show also keeps its 5 newest
// published episodes that still have audio, so a weekly or manual show never
// ends up with an empty podcast feed, and a capped feed can still list 5.
// Runs from the hourly dispatch.

import type { Sql } from "@/lib/db";
import { FEED_EPISODE_CAP } from "@/lib/feed-cap";
import { getStorage } from "@/lib/storage";
import { isCurrentShow } from "@/lib/show-kind";

export const EXPIRE_AFTER_HOURS = 48;
export const KEEP_NEWEST_EPISODES = FEED_EPISODE_CAP;
const BATCH = 200;

export async function expireStaleEpisodes(
  db: Sql,
  storage: { delete(id: string): Promise<void> } = getStorage(),
): Promise<string[]> {
  // Old episodes of evergreen shows are skipped, not deleted, so they stay in
  // the result set: page past them with an offset so they can't starve the
  // "about today" ones behind them.
  const expired: string[] = [];
  let skipped = 0;
  // No page cap: the loop ends when a page comes back short, so every expired
  // episode is seen each run however many evergreen ones sit ahead of it.
  for (;;) {
    const rows = (await db`
      select e.id, s.style_guide from episodes e join shows s on s.id = e.show_id
      where e.status = 'published' and e.keep = 0
        and e.published_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ${`-${EXPIRE_AFTER_HOURS} hours`})
        and e.id not in (
          select kept.id from episodes kept
          where kept.show_id = e.show_id
            and kept.status = 'published'
            and kept.audio_url is not null and kept.byte_size > 0 and kept.published_at is not null
          order by kept.published_at desc, kept.created_at desc, kept.id desc
          limit ${KEEP_NEWEST_EPISODES}
        )
      order by e.published_at, e.id limit ${BATCH} offset ${skipped}
    `) as { id: string; style_guide: string | null }[];
    for (const row of rows) {
      if (!isCurrentShow(row.style_guide)) {
        skipped++;
        continue;
      }
      // Row first: if the audio delete then fails, we leak a file, never a dead episode.
      // The newest-episode check is repeated here so a publish between the
      // select and the delete cannot drop a show below its kept episodes.
      const gone = (await db`delete from episodes
        where id = ${row.id} and keep = 0 and status = 'published'
          and id not in (
            select kept.id from episodes kept
            where kept.show_id = episodes.show_id
              and kept.status = 'published'
              and kept.audio_url is not null and kept.byte_size > 0 and kept.published_at is not null
            order by kept.published_at desc, kept.created_at desc, kept.id desc
            limit ${KEEP_NEWEST_EPISODES}
          )
        returning id`) as { id: string }[];
      if (!gone[0]) {
        skipped++;
        continue;
      }
      await storage.delete(row.id).catch((err) => console.warn(`expire: audio for ${row.id} not deleted`, err));
      expired.push(row.id);
    }
    if (rows.length < BATCH) break;
  }
  return expired;
}
