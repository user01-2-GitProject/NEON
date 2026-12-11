import { sql } from "@/lib/db";
import { getStorage } from "@/lib/storage";
import { liveRoute } from "@/lib/live-http";

export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ turnId: string }> }) {
  const { turnId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(turnId)) return new Response("Not found", { status: 404 });
  const rows = (await sql`
    select t.session_id, (s.is_channel and (
      (not t.dropped and (t.air_at is null or t.air_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now','+5 seconds')))
      -- bumper masters: canned station IDs and promos, played as filler
      or (t.segment = 'bumper' and t.dropped and t.seq < 0))) as public_channel
    from live_turns t join live_sessions s on s.id = t.session_id where t.id = ${turnId}
  `) as { session_id: string; public_channel: boolean }[];
  if (!rows[0]) return new Response("Not found", { status: 404 });
  // NEON Live channel audio is public once it airs (and filler always); other rooms need sign-in.
  if (rows[0].public_channel) return serve(turnId);
  return liveRoute(req, { sessionId: rows[0].session_id }, () => serve(turnId));
}

async function serve(turnId: string): Promise<Response> {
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
}
