import { NextResponse } from "next/server";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { checkTurn, getSession, listTurns, postTurn } from "@/lib/live";
import { liveRoute } from "@/lib/live-http";
import { speakTurn } from "@/lib/live-voice";
import { claimVoicing, holdUnready, isChannelSession, makeRoomForReply } from "@/lib/live-channel";
import { startChannel } from "@/lib/live-channel-runtime";
import { resolveAgentChat, runLiveAgents } from "@/lib/live-agents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Polling feed: GET ?after=<seq> returns up to 200 newer turns, oldest first.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { sessionId: id }, async () => {
    const [session, channel] = await Promise.all([getSession(sql, id), isChannelSession(sql, id)]);
    if (!session) return NextResponse.json({ error: "We couldn't find that live show." }, { status: 404 });
    // NEON Live channel (the app reads it here): hold lines still being voiced.
    if (channel) await holdUnready(sql, id).catch((err) => console.error(`[live-channel] hold: ${err instanceof Error ? err.message : String(err)}`));
    const turns = await listTurns(sql, id, new URL(req.url).searchParams.get("after"));
    return NextResponse.json({ turns });
  });
}

// Self-service: speak or chat as the caller's own participant. Body: { kind, text }.
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { sessionId: id }, async (caller) => {
    const turn = checkTurn(await req.json().catch(() => null));
    const posted = await postTurn(sql, caller, id, turn);
    if (turn.kind === "speech") after(() => speakTurn(posted.id));
    // On the NEON Live channel the hosts answer whoever just spoke.
    if (await isChannelSession(sql, id)) {
      after(async () => {
        await makeRoomForReply(sql, id);
        await startChannel({ wake: false, force: true });
      });
    } else {
      // A plain room: let the owner's AI guests answer too, and voice their lines.
      after(async () => {
        const agentTurnIds = await runLiveAgents(id, (provider) => resolveAgentChat(provider));
        for (const turnId of agentTurnIds) {
          if (await claimVoicing(sql, turnId)) await speakTurn(turnId);
        }
      });
    }
    return NextResponse.json({ seq: posted.seq }, { status: 201 });
  });
}
