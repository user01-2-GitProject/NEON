import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { checkSchedule, listUpcoming, scheduleLive } from "@/lib/live-schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// What's on air and coming up. Anyone may read it (guests too).
export async function GET() {
  return NextResponse.json({ lives: await listUpcoming(sql) });
}

// Schedule a live: jimmy, Matt, or an agent token one of them made. Makes the
// session and a pinned thread in the message board's Live category.
export async function POST(req: Request) {
  return liveRoute(req, { ownerOnly: true }, async (caller) => {
    const input = checkSchedule(await req.json().catch(() => null));
    return NextResponse.json(await scheduleLive(sql, caller, input), { status: 201 });
  });
}
