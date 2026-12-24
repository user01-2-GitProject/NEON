import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { ForumError, deleteReply, updateReply } from "@/lib/forum";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Edit a reply (author) or hide/unhide it (owner).
export async function PATCH(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const { id } = await params;
    await updateReply(sql, caller, id, await req.json().catch(() => null));
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}

// Delete a reply (author or owner).
export async function DELETE(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  try {
    const { id } = await params;
    await deleteReply(sql, caller, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof ForumError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
