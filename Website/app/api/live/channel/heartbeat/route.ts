import { NextResponse } from "next/server";
import { after } from "next/server";
import { sql } from "@/lib/db";
import { clientIp, createRateLimiter } from "@/lib/rate-limit";
import { ensureChannel, recordViewer } from "@/lib/live-channel";
import { runChannel } from "@/lib/live-channel-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createRateLimiter({ limit: 12, windowMs: 60_000 });

// Public: "I'm watching /live". Wakes an idle channel and keeps it fed.
// Body: { viewer_id } — a random id the browser keeps for itself.
export async function POST(req: Request) {
  if (!limiter.hit(clientIp(req)).ok) return NextResponse.json({ error: "Slow down." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { viewer_id?: unknown } | null;
  const viewerId = typeof body?.viewer_id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.viewer_id) ? body.viewer_id : null;
  if (!viewerId) return NextResponse.json({ error: "viewer_id is required" }, { status: 400 });
  const ids = await ensureChannel(sql);
  const { wasIdle, viewers } = await recordViewer(sql, viewerId, ids.sessionId);
  after(() => runChannel({ wake: wasIdle, ids }));
  return NextResponse.json({ ok: true, woke: wasIdle, viewers });
}
