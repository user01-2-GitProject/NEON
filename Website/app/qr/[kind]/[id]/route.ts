import { encode as encodePng } from "fast-png";
import { sql } from "@/lib/db";
import { qrPixels, qrSvg } from "@/lib/qr";
import { pagePath, parseMoment } from "@/lib/share-links";
import { findEpisode, findShow, shareOrigin } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ kind: string; id: string }> };

// A QR code that opens an episode, a show or NEON Live. It only ever holds a
// NEON address, and only one that anyone can already open.
export async function GET(req: Request, { params }: Params) {
  const { kind, id } = await params;
  const query = new URL(req.url).searchParams;
  const found = kind === "live" || (kind === "episode" ? await findEpisode(sql, id) : kind === "show" ? await findShow(sql, id) : null);
  if (!found) return new Response("Not found", { status: 404 });
  const at = kind === "episode" ? parseMoment(query.get("t")) : 0;
  const link = `${shareOrigin(req)}${pagePath(kind as "episode" | "show" | "live", id.toLowerCase())}${at ? `?t=${at}` : ""}`;
  const headers = { "Cache-Control": "public, max-age=3600" };
  if (query.get("format") === "png") {
    const { width, height, data } = qrPixels(link);
    return new Response(new Uint8Array(encodePng({ width, height, data, channels: 3 })), {
      headers: { ...headers, "Content-Type": "image/png", "Content-Disposition": `attachment; filename="neon-${kind}-qr.png"` },
    });
  }
  return new Response(qrSvg(link), { headers: { ...headers, "Content-Type": "image/svg+xml" } });
}
