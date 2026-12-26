import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { ForumError, createThread } from "@/lib/forum";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Start a new thread: { title, category, body }. Any signed-in user may post.
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const thread = await createThread(sql, caller, await req.json().catch(() => null));
    return NextResponse.json({ thread }, { status: 201 });
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
