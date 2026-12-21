// Episodes of "about today" shows (daily news, sports, markets) go stale fast,
// so they're deleted 48 hours after they air, audio included. An owner can pin
// one with "Keep forever" (episodes.keep). Runs from the hourly dispatch.

import type { Sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { isCurrentShow } from "@/lib/show-kind";

export const EXPIRE_AFTER_HOURS = 48;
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
      order by e.published_at, e.id limit ${BATCH} offset ${skipped}
    `) as { id: string; style_guide: string | null }[];
    for (const row of rows) {
      if (!isCurrentShow(row.style_guide)) {
        skipped++;
        continue;
      }
      // Row first: if the audio delete then fails, we leak a file, never a dead episode.
      const gone = (await db`delete from episodes where id = ${row.id} and keep = 0 returning id`) as { id: string }[];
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
