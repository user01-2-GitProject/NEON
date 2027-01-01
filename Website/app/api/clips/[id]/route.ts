import { NextResponse } from "next/server";
import { clipIsUp, clipKey, hideClip } from "@/lib/clips";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { replayBucket, serveReplayObject } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// The video, for anyone, while it is on the home page. Kept only five minutes by
// browsers, so one that is taken down is soon gone.
async function serve(req: Request, { params }: Params) {
  const { id } = await params;
  if (!(await clipIsUp(sql, id))) return NextResponse.json({ error: "We couldn't find that clip." }, { status: 404 });
  return serveReplayObject(req, await replayBucket(), clipKey(id), "public, max-age=300");
}
export const GET = serve;
export const HEAD = serve;

// Owners only: take it off the home page.
export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    await hideClip(sql, caller, id);
    return NextResponse.json({ ok: true });
  });
}
