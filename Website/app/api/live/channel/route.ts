import { NextResponse } from "next/server";
import { after } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { isLiveOwner } from "@/lib/live";
import { ensureChannel, feed, updateChannel } from "@/lib/live-channel";
import { runChannel } from "@/lib/live-channel-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function ownerCaller(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  return caller && isLiveOwner(caller) ? caller : null;
}

// Public: what's on NEON Live. GET ?after=<seq> returns newer aired lines.
export async function GET(req: Request) {
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0);
  const ids = await ensureChannel(sql);
  const owner = Boolean(await ownerCaller(req));
  const body = await feed(sql, ids, Number.isSafeInteger(after) && after >= 0 ? after : 0, owner);
  return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
}

// Owners: { genre?, delay_seconds?, enabled?, drop_turn_id?, flush? }
export async function PATCH(req: Request) {
  if (!(await ownerCaller(req))) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const ids = await ensureChannel(sql);
  try {
    await updateChannel(sql, ids.sessionId, body);
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 400 });
  }
  // A new genre or switching back on: refill the queue for anyone watching.
  if (body.genre !== undefined || body.enabled === true) after(() => runChannel({ wake: false, force: true, ids }));
  return NextResponse.json(await feed(sql, ids, 0, true));
}
