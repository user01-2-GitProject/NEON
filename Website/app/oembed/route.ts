import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { embedHeight, embedHtml, pagePath, readAddress, shareArtPath } from "@/lib/share-links";
import { shareOrigin, shareTarget, showIdForToken } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WIDTH = 640;
/** The player's smallest useful height: one bar with play and the title. */
const MIN_HEIGHT = 60;

const refuse = (status: number, error: string) => Response.json({ error }, { status, headers: { "Access-Control-Allow-Origin": "*" } });

function limit(raw: string | null, usual: number, least: number): number {
  const max = Number(raw);
  return raw && Number.isFinite(max) && max > 0 ? Math.max(least, Math.min(usual, Math.floor(max))) : usual;
}

// oEmbed (oembed.com): how WordPress and other sites turn a pasted NEON link
// into a player by themselves. Our pages point here with a <link> tag.
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  if ((query.get("format") ?? "json") !== "json") return refuse(501, "Only JSON is available.");
  const origin = shareOrigin(req);
  const address = readAddress(query.get("url") ?? "", [new URL(origin).hostname]);
  if (!address) return refuse(404, "That isn't a NEON page that can be shared.");
  try {
    const kind = address.kind === "listen" ? "show" : address.kind;
    const id = address.kind === "listen" ? await showIdForToken(sql, address.id) : address.id;
    const target = id ? await shareTarget(sql, kind, id, origin) : null;
    if (!target?.embeds) return refuse(404, "There's no player for that page.");
    const width = limit(query.get("maxwidth"), WIDTH, 200);
    const height = limit(query.get("maxheight"), embedHeight(kind), MIN_HEIGHT);
    return Response.json(
      {
        version: "1.0",
        type: "rich",
        provider_name: "NEON",
        provider_url: `${origin}/`,
        title: target.title,
        author_name: target.show?.title ?? target.title,
        author_url: target.show ? `${origin}${pagePath("show", target.show.id)}` : `${origin}${pagePath(kind, target.id)}`,
        thumbnail_url: `${origin}${shareArtPath(kind, target.id, "square", target.version)}`,
        thumbnail_width: 480,
        thumbnail_height: 480,
        html: embedHtml(target, origin, { width: String(width), height }, address.at),
        width,
        height,
        cache_age: 3600,
      },
      { headers: { "Cache-Control": "public, max-age=300", "Access-Control-Allow-Origin": "*" } },
    );
  } catch (err) {
    sanitizeError(err, "oembed");
    return refuse(503, "Try again in a minute.");
  }
}
