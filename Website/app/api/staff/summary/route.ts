import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireStaff } from "@/lib/require-staff";
import { siteSummary, sinceFrom } from "@/lib/staff-moderation";
import { sanitizeError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/staff/summary?range=7d: plays by show and episode, signups, new
// shows, episodes published. Owner or staff.
export async function GET(req: Request) {
  const caller = await requireStaff(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const out = await siteSummary(sql, sinceFrom(new URL(req.url).searchParams.get("range")));
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "staff summary") }, { status: 500 });
  }
}
