import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { ForumError, deleteThread, updateThread } from "@/lib/forum";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Edit a thread (author: title/category/body) or pin/hide it (owner).
export async function PATCH(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const { id } = await params;
    await updateThread(sql, caller, id, await req.json().catch(() => null));
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

// Delete a thread (author or owner). Replies go with it.
export async function DELETE(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const { id } = await params;
    await deleteThread(sql, caller, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
