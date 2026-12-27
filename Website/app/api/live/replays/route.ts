import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { isLiveOwner } from "@/lib/live";
import { liveRoute } from "@/lib/live-http";
import { checkNewReplay, createReplay, listReplays, replayBucket } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Approved replays for everyone (guests too); owners also get drafts.
export async function GET(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  const owner = caller !== null && isLiveOwner(caller);
  return NextResponse.json({ replays: await listReplays(sql, { includeDrafts: owner }) });
}

// Owner-only: start uploading a recording. Answers how to cut it into parts.
export async function POST(req: Request) {
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    const input = checkNewReplay(await req.json().catch(() => null));
    return NextResponse.json(await createReplay(sql, await replayBucket(), caller, input), { status: 201 });
  });
}
