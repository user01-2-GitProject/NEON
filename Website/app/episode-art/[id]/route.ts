import { sql } from "@/lib/db";
import { artworkPath } from "@/lib/cover";
import { artworkVersion, episodeArtwork, isEpisodeId } from "@/lib/episode-art";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// An episode's picture (public, like the feed that points at it). An episode
// without one, or whose picture is missing from storage, sends you to its
// show's cover instead.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  if (!isEpisodeId(id)) return new Response("Not found", { status: 404 });
  const rows = (await sql`
    select e.id, e.image_url, s.id as show_id, s.title as show_title, s.image_url as show_image_url
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id}
  `) as { id: string; image_url: string | null; show_id: string; show_title: string; show_image_url: string | null }[];
  const row = rows[0];
  if (!row) return new Response("Not found", { status: 404 });

  const path = episodeArtwork(row);
  if (path) {
    const key = artworkVersion(path) ?? row.id;
    const art = await getStorage().getEpisodeArt(key).catch(() => null);
    if (art) {
      return new Response(new Uint8Array(art.bytes), {
        headers: {
          "Content-Type": art.contentType,
          "Content-Length": String(art.bytes.length),
          "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }
  }
  const cover = artworkPath({ id: row.show_id, title: row.show_title, image_url: row.show_image_url });
  return Response.redirect(new URL(cover, req.url).href, 302);
}
