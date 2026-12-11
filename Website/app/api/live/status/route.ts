import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { activeViewers } from "@/lib/live-channel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Is NEON Live on the air right now (anyone listening)? The header's LIVE chip reads this.
export async function GET() {
  let listening = 0;
  try {
    listening = await activeViewers(sql);
  } catch {
    listening = 0;
  }
  return NextResponse.json({ live: listening > 0, listening }, { headers: { "Cache-Control": "no-store" } });
}
