import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { ForumError, reportPost } from "@/lib/forum";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Report a thread or reply: { target_type: "thread" | "reply", target_id, reason? }.
// Any signed-in user may report a post that is not their own.
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    return NextResponse.json(await reportPost(sql, caller, await req.json().catch(() => null)));
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
