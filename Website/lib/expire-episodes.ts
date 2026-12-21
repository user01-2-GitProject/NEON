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
  const rows = (await db`
    select e.id, s.style_guide from episodes e join shows s on s.id = e.show_id
    where e.status = 'published' and e.keep = 0
      and e.published_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ${`-${EXPIRE_AFTER_HOURS} hours`})
    order by e.published_at limit ${BATCH}
  `) as { id: string; style_guide: string | null }[];
  const expired: string[] = [];
  for (const row of rows) {
    if (!isCurrentShow(row.style_guide)) continue;
    await storage.delete(row.id);
    await db`delete from episodes where id = ${row.id} and keep = 0`;
    expired.push(row.id);
  }
  return expired;
}
