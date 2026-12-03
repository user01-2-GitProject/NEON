import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { LiveError } from "@/lib/live";
import { moderateChat } from "@/lib/live-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Owners: { message_id, action } where action is hide | mute_hour | mute |
// unmute | subscriber_on | subscriber_off (the last four act on the writer).
export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  try {
    return NextResponse.json(await moderateChat(sql, caller, await req.json().catch(() => null)));
  } catch (err) {
    if (err instanceof LiveError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
