import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { LiveError, UUID_RE } from "@/lib/live";
import { removeAgent, setAgentEnabled } from "@/lib/live-agents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string; agentId: string }> };

// Owner-only: { enabled: boolean } turns an agent's answers on or off.
export async function PATCH(req: Request, { params }: Params) {
  const { id, agentId } = await params;
  return liveRoute(req, { sessionId: id, ownerOnly: true }, async () => {
    if (!UUID_RE.test(agentId)) throw new LiveError("We couldn't find that agent.", 404);
    const body = (await req.json().catch(() => null)) as { enabled?: unknown } | null;
    if (typeof body?.enabled !== "boolean") throw new LiveError("enabled must be true or false.", 400);
    if (!(await setAgentEnabled(sql, id, agentId, body.enabled))) throw new LiveError("We couldn't find that agent.", 404);
    return NextResponse.json({ ok: true, enabled: body.enabled });
  });
}

// Owner-only: removes the agent from the room.
export async function DELETE(req: Request, { params }: Params) {
  const { id, agentId } = await params;
  return liveRoute(req, { sessionId: id, ownerOnly: true }, async () => {
    if (!UUID_RE.test(agentId) || !(await removeAgent(sql, id, agentId))) throw new LiveError("We couldn't find that agent.", 404);
    return NextResponse.json({ ok: true });
  });
}
