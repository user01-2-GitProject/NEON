import { after } from "next/server";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { LiveError, UUID_RE } from "@/lib/live";
import { liveRoute } from "@/lib/live-http";
import { speakTurn } from "@/lib/live-voice";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// Retry synthesis for one of the caller's own speech turns.
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { sessionId: id }, async (caller) => {
    const body = await req.json().catch(() => null) as { turn_id?: unknown } | null;
    if (typeof body?.turn_id !== "string" || !UUID_RE.test(body.turn_id)) {
      throw new LiveError("turn_id is required", 400);
    }
    const rows = (await sql`
      select t.id, t.audio_status
      from live_turns t join live_participants p on p.id = t.participant_id
      where t.id = ${body.turn_id} and t.session_id = ${id} and t.kind = 'speech'
        and p.user_id = ${caller.userId}
        and p.token_id is not distinct from ${caller.tokenId}::uuid
        and p.via = ${caller.tokenId ? "token" : "browser"}
    `) as { id: string; audio_status: string }[];
    if (!rows[0]) throw new LiveError("that speech turn cannot be retried", 404);
    if (rows[0].audio_status === "ready") return NextResponse.json({ accepted: false, audio_status: "ready" });
    if (rows[0].audio_status === "pending") return NextResponse.json({ accepted: true, audio_status: "pending" }, { status: 202 });
    const claimed = (await sql`
      update live_turns set audio_status = 'pending'
      where id = ${rows[0].id} and audio_status = 'failed'
      returning id
    `) as { id: string }[];
    if (!claimed[0]) return NextResponse.json({ accepted: true, audio_status: "pending" }, { status: 202 });
    after(() => speakTurn(claimed[0].id));
    return NextResponse.json({ accepted: true }, { status: 202 });
  });
}
