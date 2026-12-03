import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { LiveError } from "@/lib/live";
import { ensureChannel } from "@/lib/live-channel";
import { postChat } from "@/lib/live-chat";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Post to the NEON Live chat: { name, body }. Subscribers and owners only.
// Reading comes with the public channel feed (GET /api/live/channel).
export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Sign in to chat." }, { status: 401 });
  try {
    const ids = await ensureChannel(sql);
    const message = await postChat(sql, caller, ids.sessionId, await req.json().catch(() => null));
    return NextResponse.json({ message });
  } catch (err) {
    if (err instanceof LiveError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
