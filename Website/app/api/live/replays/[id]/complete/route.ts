import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { completeReplay, replayBucket } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Owner-only: every part is in; join them and save the replay as a draft.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) =>
    NextResponse.json({ replay: await completeReplay(sql, await replayBucket(), caller, id, await req.json().catch(() => null)) }),
  );
}
