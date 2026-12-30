import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { LIVE_ID, parseMoment, readAddress, shareMenu } from "@/lib/share-links";
import { shareOrigin, shareTarget, showIdForToken } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Everything the share menu shows, for the website and the mobile app.
// ?kind=episode&id=…, ?kind=show&id=…, ?kind=live, or ?url= any NEON address.
// docs/SHARE-CONTRACT.md has the shape of the answer.
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const origin = shareOrigin(req);
  const missing = () => NextResponse.json({ error: "That can't be shared right now." }, { status: 404 });
  try {
    const raw = query.get("url");
    const address = raw ? readAddress(raw, [new URL(origin).hostname]) : null;
    const kind = address?.kind ?? query.get("kind");
    let id = address?.id ?? (kind === "live" ? LIVE_ID : query.get("id"));
    if (kind === "listen") id = id && (await showIdForToken(sql, id));
    const target = id && (kind === "episode" || kind === "show" || kind === "live" || kind === "listen")
      ? await shareTarget(sql, kind === "listen" ? "show" : kind, id, origin)
      : null;
    if (!target) return missing();
    const at = query.has("t") ? parseMoment(query.get("t")) : (address?.at ?? 0);
    return NextResponse.json(shareMenu(target, origin, at), { headers: { "Cache-Control": "public, max-age=60" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "share menu") }, { status: 500 });
  }
}
