import { sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { liveRoute } from "@/lib/live-http";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ turnId: string }> }) {
  const { turnId } = await params;
  const rows = (await sql`select session_id from live_turns where id = ${turnId}`) as { session_id: string }[];
  if (!rows[0]) return new Response("Not found", { status: 404 });
  return liveRoute(req, { sessionId: rows[0].session_id }, async () => {
    const stored = await getStorage().getLiveTurn(turnId);
    if (!stored) return new Response("Not found", { status: 404 });
    return new Response(new Uint8Array(stored.bytes), {
      headers: {
        "Content-Type": stored.contentType,
        "Content-Length": String(stored.bytes.length),
        "Cache-Control": "private, max-age=3600",
        "Accept-Ranges": "bytes",
      },
    });
  });
}
