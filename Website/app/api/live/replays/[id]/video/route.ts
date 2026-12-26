import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { canWatch, getReplay, replayBucket, serveReplayObject, videoKey } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The recording, with Range for seeking. Approved: anyone. Draft: owners only.
async function serve(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const replay = await getReplay(sql, id);
  const caller = replay && replay.status !== "approved"
    ? await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql })
    : null;
  if (!replay || replay.status === "uploading" || !canWatch(replay, caller)) {
    return NextResponse.json({ error: "We couldn't find that replay." }, { status: 404 });
  }
  const cache = replay.status === "approved" ? "public, max-age=3600" : "private, no-store";
  return serveReplayObject(req, await replayBucket(), videoKey(id), cache);
}

export const GET = serve;
export const HEAD = serve;
