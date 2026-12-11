import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { clientIp, createLimiter } from "@/lib/rate-limit";
import { channelNeedsWork, ensureChannel, readyBumpers, recordViewer } from "@/lib/live-channel";
import { agentsNeedWork } from "@/lib/live-agents";
import { startChannel } from "@/lib/live-channel-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("HEARTBEAT_RATE_LIMIT");

// Public: "I'm watching NEON Live" (website or app). Wakes an idle channel and
// keeps it fed. Body: { viewer_id } — a random id the client keeps for itself.
// Returns the filler clips too, so the app can play them while hosts are held.
export async function POST(req: Request) {
  if (!(await limiter.hit(clientIp(req))).ok) return NextResponse.json({ error: "Slow down." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { viewer_id?: unknown } | null;
  const viewerId = typeof body?.viewer_id === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(body.viewer_id) ? body.viewer_id : null;
  if (!viewerId) return NextResponse.json({ error: "viewer_id is required" }, { status: 400 });
  const ids = await ensureChannel(sql);
  const { wasIdle, viewers } = await recordViewer(sql, viewerId, ids.sessionId);
  // Only start a background pass when there's something to do, so a room full
  // of listeners doesn't queue a job per heartbeat.
  if (wasIdle || (await channelNeedsWork(sql, ids.sessionId)) || (await agentsNeedWork(sql, ids.sessionId))) {
    await startChannel({ wake: wasIdle }).catch((err) => console.error(`[live-channel] start: ${err instanceof Error ? err.message : String(err)}`));
  }
  const bumpers = await readyBumpers(sql, ids.sessionId).catch(() => []);
  return NextResponse.json({ ok: true, woke: wasIdle, viewers, session_id: ids.sessionId, bumpers });
}
