import { NextResponse } from "next/server";
import { addStill, clipIsUp, clipKey, hideClip, STILL_MAX_BYTES, stillKey } from "@/lib/clips";
import { sql } from "@/lib/db";
import { LiveError } from "@/lib/live";
import { liveRoute } from "@/lib/live-http";
import { replayBucket, serveReplayObject } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// The video (or its still, with ?still), for anyone, while it is on the home page. Kept only five minutes by
// browsers, so one that is taken down is soon gone.
async function serve(req: Request, { params }: Params) {
  const { id } = await params;
  if (!(await clipIsUp(sql, id))) return NextResponse.json({ error: "We couldn't find that clip." }, { status: 404 });
  return serveReplayObject(req, await replayBucket(), new URL(req.url).searchParams.has("still") ? stillKey(id) : clipKey(id), "public, max-age=300");
}
export const GET = serve;
export const HEAD = serve;

// Owners only: the clip's still picture. The body is the JPEG itself.
export async function PUT(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    if (Number(req.headers.get("content-length")) > STILL_MAX_BYTES) throw new LiveError("That picture is too big.", 413);
    await addStill(sql, await replayBucket(), caller, id, new Uint8Array(await req.arrayBuffer()));
    return NextResponse.json({ ok: true });
  });
}

// Owners only: take it off the home page.
export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    await hideClip(sql, caller, id);
    return NextResponse.json({ ok: true });
  });
}
