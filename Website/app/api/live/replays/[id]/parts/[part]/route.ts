import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { REPLAY_PART_SIZE, replayBucket, uploadReplayPart } from "@/lib/live-replays";
import { LiveError } from "@/lib/live";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Owner-only: one part of the recording, as the raw bytes of the request.
export async function PUT(req: Request, { params }: { params: Promise<{ id: string; part: string }> }) {
  const { id, part } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    const declared = Number(req.headers.get("content-length") || 0);
    if (declared > REPLAY_PART_SIZE) throw new LiveError("That part is too big.", 413);
    const bytes = new Uint8Array(await req.arrayBuffer());
    return NextResponse.json(await uploadReplayPart(sql, await replayBucket(), caller, id, Number(part), bytes));
  });
}
