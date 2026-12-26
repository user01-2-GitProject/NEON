import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { callerCanManageShow } from "@/lib/show-access";
import type { Briefing } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; briefingId: string }> };

export async function PATCH(req: Request, { params }: Params) {
  const { id, briefingId } = await params;
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  const body = await req.json().catch(() => ({}));
  const isActive = Boolean(body.is_active);

  const rows = (await sql`
    update show_briefings set is_active = ${isActive}
    where id = ${briefingId} and show_id = ${id}
    returning *
  `) as Briefing[];
  if (!rows[0]) return NextResponse.json({ error: "We couldn't find that briefing." }, { status: 404 });
  return NextResponse.json({ briefing: rows[0] });
}

export async function DELETE(req: Request, { params }: Params) {
  const { id, briefingId } = await params;
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  await sql`delete from show_briefings where id = ${briefingId} and show_id = ${id}`;
  return NextResponse.json({ ok: true });
}
