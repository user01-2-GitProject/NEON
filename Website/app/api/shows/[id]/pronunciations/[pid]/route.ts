import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { callerCanManageShow } from "@/lib/show-access";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; pid: string }> };

export async function DELETE(req: Request, { params }: Params) {
  const { id, pid } = await params;
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  await sql`delete from show_pronunciations where id = ${pid} and show_id = ${id}`;
  return NextResponse.json({ ok: true });
}
