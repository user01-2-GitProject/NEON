import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { getPaidCaps } from "@/lib/limits";
import { plusStatus } from "@/lib/play-billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The app's NEON Glow screen: whether purchases are on, the Play product, the
// caller's account id to hand Play, their Plus state and what Plus unlocks.
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const caps = await getPaidCaps(sql, "glow");
  const status = await plusStatus(sql, caller.userId, { shows: caps.shows, episodesPerMonth: caps.episodesPerMonth });
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
