import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { ForumError, createReply } from "@/lib/forum";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Reply to a thread: { body }. Any signed-in user may reply.
export async function POST(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const { id } = await params;
    const reply = await createReply(sql, caller, id, await req.json().catch(() => null));
    return NextResponse.json({ reply }, { status: 201 });
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
