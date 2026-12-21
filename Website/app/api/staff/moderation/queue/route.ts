import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireStaff } from "@/lib/require-staff";
import { moderationQueue, sinceFrom } from "@/lib/staff-moderation";
import { sanitizeError } from "@/lib/errors";

export const runtime = "nodejs";

// GET /api/staff/moderation/queue?range=1d: member shows (with covers),
// episodes and LIVE chat, flagged items first. Owner or staff.
export async function GET(req: Request) {
  const caller = await requireStaff(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const out = await moderationQueue(sql, sinceFrom(new URL(req.url).searchParams.get("range")));
    return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "moderation queue") }, { status: 500 });
  }
}
