import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { callerCanManageShow } from "@/lib/show-access";
import { embedsOff } from "@/lib/sharing";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

/** The show's maker, NEON's owners and staff. Everyone else gets the same answer as for a missing show. */
async function manager(req: Request, id: string): Promise<NextResponse | null> {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  return (await callerCanManageShow(sql, id, caller)) ? null : NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
}

/** May other websites show this show's player? */
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  return (await manager(req, id)) ?? NextResponse.json({ allowed: !(await embedsOff(sql, id)) });
}

/** { "allowed": false } stops every player already out there within about a minute. */
export async function PUT(req: Request, { params }: Params) {
  const { id } = await params;
  const refused = await manager(req, id);
  if (refused) return refused;
  const body = (await req.json().catch(() => null)) as { allowed?: unknown } | null;
  if (typeof body?.allowed !== "boolean") return NextResponse.json({ error: "Send allowed as true or false." }, { status: 400 });
  const rows = (await sql`update shows set embeds_off = ${!body.allowed} where id = ${id} returning id`) as { id: string }[];
  if (!rows[0]) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  return NextResponse.json({ allowed: body.allowed });
}
