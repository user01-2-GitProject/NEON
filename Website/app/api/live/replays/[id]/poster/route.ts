import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { liveRoute } from "@/lib/live-http";
import { POSTER_MAX_BYTES, canWatch, getReplay, posterKey, putReplayPoster, replayBucket, serveReplayObject } from "@/lib/live-replays";
import { LiveError } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The replay's picture. Approved: anyone. Draft: owners only.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const replay = await getReplay(sql, id);
  const caller = replay && replay.status !== "approved"
    ? await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql })
    : null;
  if (!replay?.has_poster || !canWatch(replay, caller)) return NextResponse.json({ error: "No picture yet." }, { status: 404 });
  return serveReplayObject(req, await replayBucket(), posterKey(id), replay.status === "approved" ? "public, max-age=3600" : "private, no-store");
}

// Owner-only: set the picture (the website takes a frame from the video).
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    if (Number(req.headers.get("content-length") || 0) > POSTER_MAX_BYTES) throw new LiveError("The picture is limited to 5 MB.", 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    const replay = await putReplayPoster(sql, await replayBucket(), caller, id, bytes, req.headers.get("content-type") || "");
    return NextResponse.json({ replay });
  });
}
