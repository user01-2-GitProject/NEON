import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { updateReplay } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Owner-only: Approve (status approved), Hide (status draft), or fix the title, topic or date.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return liveRoute(req, { ownerOnly: true }, async (caller) =>
    NextResponse.json({ replay: await updateReplay(sql, caller, id, await req.json().catch(() => null)) }),
  );
}
