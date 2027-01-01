import { sql } from "@/lib/db";
import { checkAvatar } from "@/lib/profile";

// On Google sign-in, use their Google photo as the profile picture, but only when the
// member has not uploaded one themselves. Never blocks or fails a sign-in.
const GOOGLE_PHOTO_HOST = /^lh\d*\.googleusercontent\.com$/;

export async function adoptGoogleAvatar(userId: string, pictureUrl: unknown): Promise<void> {
  try {
    if (typeof pictureUrl !== "string") return;
    const url = new URL(pictureUrl);
    // Only Google's own photo host, so a profile claim can't point us at an arbitrary address.
    if (url.protocol !== "https:" || !GOOGLE_PHOTO_HOST.test(url.hostname)) return;
    url.search = "";
    url.pathname = url.pathname.replace(/=s\d+(-c)?$/, "") + "=s400-c";

    const existing = (await sql`select avatar_updated_at, avatar_removed from users where id = ${userId} limit 1`) as {
      avatar_updated_at: string | null;
      avatar_removed: number;
    }[];
    if (!existing[0] || existing[0].avatar_updated_at || Number(existing[0].avatar_removed)) return;

    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return;
    const bytes = Buffer.from(await res.arrayBuffer());
    const checked = checkAvatar(bytes);
    if ("error" in checked) return;

    await sql`
      insert into user_avatars (user_id, content_type, data, updated_at)
      values (${userId}, ${checked.contentType}, ${bytes}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      on conflict (user_id) do nothing
    `;
    await sql`update users set avatar_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${userId} and avatar_updated_at is null`;
  } catch {
    // The photo is a nicety; ignore any failure.
  }
}
