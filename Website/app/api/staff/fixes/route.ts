import { NextResponse } from "next/server";
import { openFixRequests } from "@/lib/council-runner";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { requireStaff } from "@/lib/require-staff";

export const runtime = "nodejs";

// GET /api/staff/fixes: scripts the owner asked Rockefeller to fix, oldest
// first, each with its instructions and material. Send the answer to
// POST /api/episodes/<episode_id>/fact-check/fix as {"edits":[{"find","replace"}]}.
export async function GET(req: Request) {
  const caller = await requireStaff(req);
  if (caller instanceof NextResponse) return caller;
  try {
    return NextResponse.json({ requests: await openFixRequests(sql) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "fix requests") }, { status: 500 });
  }
}
