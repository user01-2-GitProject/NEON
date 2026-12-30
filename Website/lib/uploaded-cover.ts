import type { sql } from "@/lib/db";

/** The cover a show's maker uploaded. One a moderator hid stays hidden until
 * it's restored or a new one is uploaded. Null (also before migration 010)
 * means the show uses the cover drawn from its name. */
export async function uploadedCover(db: typeof sql, showId: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const rows = (await db`
    select a.content_type, a.data from show_artwork a
    where a.show_id = ${showId} and coalesce((
      select m.action = 'hide' and m.created_at >= a.updated_at from moderation_actions m
      where m.target_type = 'cover' and m.target_id = a.show_id order by m.id desc limit 1
    ), 0) = 0
  `.catch(() => [])) as { content_type: string; data: Buffer }[];
  return rows[0] ? { bytes: Buffer.from(rows[0].data), contentType: rows[0].content_type } : null;
}
