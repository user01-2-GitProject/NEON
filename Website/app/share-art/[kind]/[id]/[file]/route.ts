import { artworkPath } from "@/lib/cover";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { coverBytes, drawCard, drawSquare, type ArtRow } from "@/lib/share-art";
import { findEpisode, findShow } from "@/lib/sharing";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ kind: string; id: string; file: string }> };
type EdgeCache = { match(key: string): Promise<Response | undefined>; put(key: string, res: Response): Promise<void> };

// Pictures for shared links and players (lib/share-art.ts). A draft or a
// hidden show has none, the same as for the page itself.
export async function GET(req: Request, { params }: Params) {
  const { kind, id, file } = await params;
  const missing = () => new Response("Not found", { status: 404 });
  if ((file !== "card.jpg" && file !== "square.jpg") || (kind !== "episode" && kind !== "show")) return missing();
  const row: ArtRow | null = kind === "episode" ? await findEpisode(sql, id) : await findShow(sql, id);
  if (!row) return missing();

  const cover = () => Response.redirect(new URL(artworkPath({ id: row.show_id, title: row.show_title, image_url: row.show_image_url }), req.url).href, 302);
  // Drawing takes about a second, so Cloudflare keeps the finished picture. The
  // address carries a version that changes with the title and the cover.
  const edge = (globalThis as { caches?: { default?: EdgeCache } }).caches?.default;
  const kept = await edge?.match(req.url).catch(() => undefined);
  if (kept) return new Response(kept.body, kept);
  try {
    const bytes = await coverBytes(sql, getStorage(), row);
    // The cover drawn from the show's name is already light.
    if (file === "square.jpg" && !bytes) return cover();
    const art = file === "square.jpg" ? await drawSquare(bytes!) : await drawCard(row, bytes);
    const res = new Response(new Uint8Array(art), {
      headers: { "Content-Type": "image/jpeg", "Content-Length": String(art.length), "Cache-Control": "public, max-age=86400" },
    });
    await edge?.put(req.url, res.clone()).catch(() => undefined);
    return res;
  } catch (err) {
    sanitizeError(err, "share picture");
    return cover();
  }
}
