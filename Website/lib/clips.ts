// The row of tall clips on the home page, under "Latest episodes".
//
// A clip is made in the browser (components/ClipMaker.tsx). An owner can then put
// it on NEON: the home page is NEON's own front window, so nobody else can. It is
// shown for as long as its episode and show are out, by the same rule as sharing
// (lib/sharing.ts), and can be taken down again. Nothing is deleted.
import type { Caller } from "@/lib/current-user";
import { LiveError, UUID_RE, isLiveOwner } from "@/lib/live";
import type { ReplayBucket } from "@/lib/live-replays";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** A minute at the clip maker's quality is about 27 MB. */
export const CLIP_MAX_BYTES = 40 * 1024 * 1024;
export const CLIPS_SHOWN = 12;

export type HomeClip = { id: string; episode_id: string; episode_title: string; show_title: string };

export const clipKey = (id: string) => `clips/${id}`;

/** Every mp4 opens with a box named "ftyp". */
const isMp4 = (bytes: Uint8Array) => bytes.byteLength > 12 && String.fromCharCode(...bytes.subarray(4, 8)) === "ftyp";

function requireOwner(caller: Caller) {
  if (!isLiveOwner(caller)) throw new LiveError("You don't have permission to do that.", 403);
}

export async function addClip(db: SqlFn, bucket: ReplayBucket, caller: Caller, episodeId: string, bytes: Uint8Array): Promise<{ id: string }> {
  requireOwner(caller);
  const [episode] = UUID_RE.test(episodeId)
    ? ((await db`
        select e.id from episodes e join shows s on s.id = e.show_id
        where e.id = ${episodeId} and e.status = 'published' and s.is_active
      `) as { id: string }[])
    : [];
  if (!episode) throw new LiveError("We couldn't find that episode.", 404);
  if (bytes.byteLength > CLIP_MAX_BYTES) throw new LiveError("That clip is too big. Make a shorter one.", 413);
  if (!isMp4(bytes)) throw new LiveError("A clip has to be an MP4 video.", 400);
  const id = crypto.randomUUID();
  // The video first: a row without one would be an empty box on the home page.
  await bucket.put(clipKey(id), bytes, { httpMetadata: { contentType: "video/mp4" } });
  await db`insert into clips (id, episode_id, byte_size, created_by) values (${id}, ${episode.id}, ${bytes.byteLength}, ${caller.userId})`;
  return { id };
}

/** The newest clips anyone can watch. */
export async function listClips(db: SqlFn): Promise<HomeClip[]> {
  return (await db`
    select c.id, e.id as episode_id, e.title as episode_title, s.title as show_title
    from clips c join episodes e on e.id = c.episode_id join shows s on s.id = e.show_id
    where c.hidden_at is null and e.status = 'published' and s.is_active
    order by c.created_at desc limit ${CLIPS_SHOWN}
  `) as HomeClip[];
}

export async function clipIsUp(db: SqlFn, id: string): Promise<boolean> {
  if (!UUID_RE.test(id)) return false;
  const rows = (await db`
    select c.id from clips c join episodes e on e.id = c.episode_id join shows s on s.id = e.show_id
    where c.id = ${id} and c.hidden_at is null and e.status = 'published' and s.is_active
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
