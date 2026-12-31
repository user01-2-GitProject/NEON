import { NextResponse } from "next/server";
import { ownerId } from "@/lib/token-owner";
import { sql } from "@/lib/db";
import { changeMachine, helpsAfterOk } from "@/lib/machine-jobs";

export const runtime = "nodejs";

// PATCH { enabled?, helps_after? }, owners only. Switched off, its key stops
// working at once and the piece it has goes back in line.
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { enabled?: unknown; helps_after?: unknown } | null;
  const { enabled, helps_after: helpsAfter } = body ?? {};
  if ((enabled === undefined && helpsAfter === undefined) || (enabled !== undefined && typeof enabled !== "boolean") || (helpsAfter !== undefined && !helpsAfterOk(helpsAfter))) {
    return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  }
  const changed = await changeMachine(sql, (await params).id, { enabled: enabled as boolean | undefined, helpsAfter: helpsAfter as number | undefined });
  return changed ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "That machine isn't here any more." }, { status: 404 });
}
