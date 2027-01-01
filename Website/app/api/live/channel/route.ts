import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { isLiveOwner } from "@/lib/live";
import { ensureChannel, feed, holdUnready, updateChannel } from "@/lib/live-channel";
import { startChannel } from "@/lib/live-channel-runtime";
import { chatAccess, isSubscriber, listChat } from "@/lib/live-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function anyCaller(req: Request) {
  return currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
}

async function ownerCaller(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql, requireWriteToken: true });
  return caller && isLiveOwner(caller) ? caller : null;
}

// Public: what's on NEON Live. GET ?after=<seq> returns newer aired lines.
export async function GET(req: Request) {
  const after = Number(new URL(req.url).searchParams.get("after") ?? 0);
  // Perf: the channel row and the caller read independent tables, so resolve
  // them together instead of paying ensureChannel's round-trips before the
  // caller lookup even starts. Same pattern as feed() below.
  const [ids, caller] = await Promise.all([ensureChannel(sql), anyCaller(req)]);
  const owner = Boolean(caller && isLiveOwner(caller));
  // Nothing airs without audio: hold lines still being voiced before reading.
  await holdUnready(sql, ids.sessionId).catch((err) => console.error(`[live-channel] hold: ${err instanceof Error ? err.message : String(err)}`));
  const body = await feed(sql, ids, Number.isSafeInteger(after) && after >= 0 ? after : 0, owner);
  // Chat rides along with the feed poll: everyone reads; chat_access says who may post.
  // If chat fails (say, migration 022 not applied yet), the show still plays.
  const [chat, subscriber] = await Promise.all([
    listChat(sql, ids.sessionId, { owner }).catch(() => []),
    caller ? isSubscriber(sql, caller.userId).catch(() => false) : false,
  ]);
  return NextResponse.json({ ...body, chat, chat_access: chatAccess(caller, subscriber) }, { headers: { "Cache-Control": "no-store" } });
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
  if (body.genre !== undefined || body.enabled === true) await startChannel({ wake: false, force: true }).catch((err) => console.error(`[live-channel] start: ${err instanceof Error ? err.message : String(err)}`));
  return NextResponse.json(await feed(sql, ids, 0, true));
}
