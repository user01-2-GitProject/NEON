// The row of tall clips on the home page, under "Latest episodes".
//
// A clip is made in the browser (components/ClipMaker.tsx) or picked from the
// owner's own videos (components/ClipUpload.tsx). Only an owner can put it on NEON: the home page is NEON's own front window, so nobody else can. One
// from an episode is shown for as long as that episode and its show are out, by the same rule as sharing
// (lib/sharing.ts), and can be taken down again. Nothing is deleted.
import type { Caller } from "@/lib/current-user";
import { LiveError, UUID_RE, isLiveOwner } from "@/lib/live";
import type { ReplayBucket } from "@/lib/live-replays";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** A minute at the clip maker's quality is about 27 MB. */
export const CLIP_MAX_BYTES = 40 * 1024 * 1024;
export const STILL_MAX_BYTES = 2 * 1024 * 1024;
export const CLIP_TITLE_MAX = 100;
export const CLIPS_SHOWN = 4;

export type HomeClip = { id: string; title: string; episode_id: string | null; show_title: string | null; has_still: boolean };

export const clipKey = (id: string) => `clips/${id}`;
export const stillKey = (id: string) => `clips/${id}-still`;

/** Every mp4 opens with a box named "ftyp". */
const isMp4 = (bytes: Uint8Array) => bytes.byteLength > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp";

function requireOwner(caller: Caller) {
  if (!isLiveOwner(caller)) throw new LiveError("You don't have permission to do that.", 403);
}

export async function addClip(db: SqlFn, bucket: ReplayBucket, caller: Caller, from: { episodeId?: string | null; title?: string | null }, bytes: Uint8Array): Promise<{ id: string }> {
  requireOwner(caller);
  const title = (from.title ?? "").trim().slice(0, CLIP_TITLE_MAX) || null;
  let episodeId: string | null = null;
  if (from.episodeId) {
    const [episode] = UUID_RE.test(from.episodeId)
      ? ((await db`
          select e.id from episodes e join shows s on s.id = e.show_id
          where e.id = ${from.episodeId} and e.status = 'published' and s.is_active
        `) as { id: string }[])
      : [];
    if (!episode) throw new LiveError("We couldn't find that episode.", 404);
    episodeId = episode.id;
  } else if (!title) throw new LiveError("Give the clip a title first.", 400);
  if (bytes.byteLength > CLIP_MAX_BYTES) throw new LiveError("That clip is too big. The most is 40 MB.", 413);
  if (!isMp4(bytes)) throw new LiveError("A clip has to be an MP4 video.", 400);
  const id = crypto.randomUUID();
  // The video first: a row without one would be an empty box on the home page.
  await bucket.put(clipKey(id), bytes, { httpMetadata: { contentType: "video/mp4" } });
  await db`insert into clips (id, episode_id, title, byte_size, created_by) values (${id}, ${episodeId}, ${title}, ${bytes.byteLength}, ${caller.userId})`;
  return { id };
}

/** The picture people see before they press play, so nobody loads a video they don't watch. */
export async function addStill(db: SqlFn, bucket: ReplayBucket, caller: Caller, id: string, bytes: Uint8Array): Promise<void> {
  requireOwner(caller);
  const [clip] = UUID_RE.test(id) ? ((await db`select id from clips where id = ${id}`) as { id: string }[]) : [];
  if (!clip) throw new LiveError("We couldn't find that clip.", 404);
  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!isJpeg || bytes.byteLength > STILL_MAX_BYTES) throw new LiveError("The picture has to be a JPEG of 2 MB at most.", 400);
  await bucket.put(stillKey(clip.id), bytes, { httpMetadata: { contentType: "image/jpeg" } });
  await db`update clips set has_still = 1 where id = ${clip.id}`;
}

/** The newest clips anyone can watch. */
export async function listClips(db: SqlFn): Promise<HomeClip[]> {
  const rows = (await db`
    select c.id, c.has_still, e.id as episode_id, coalesce(c.title, e.title) as title, s.title as show_title
    from clips c left join episodes e on e.id = c.episode_id left join shows s on s.id = e.show_id
    where c.hidden_at is null and (c.episode_id is null or (e.status = 'published' and s.is_active))
    order by c.created_at desc limit ${CLIPS_SHOWN}
  `) as HomeClip[];
  return rows.map((row) => ({ ...row, has_still: Boolean(row.has_still) }));
}

export async function clipIsUp(db: SqlFn, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const rows = (await db`
    select c.id from clips c left join episodes e on e.id = c.episode_id left join shows s on s.id = e.show_id
    where c.id = ${id} and c.hidden_at is null and (c.episode_id is null or (e.status = 'published' and s.is_active))
  `) as unknown[];
  return rows.length > 0;
}

export async function hideClip(db: SqlFn, caller: Caller, id: string): Promise<void> {
  requireOwner(caller);
  const rows = UUID_RE.test(id)
    ? ((await db`update clips set hidden_at = coalesce(hidden_at, strftime('%Y-%m-%dT%H:%M:%fZ','now')) where id = ${id} returning id`) as unknown[])
    : [];
  if (!rows.length) throw new LiveError("We couldn't find that clip.", 404);
}
