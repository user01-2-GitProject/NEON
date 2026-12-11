import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { liveRoute } from "@/lib/live-http";
import { LiveError } from "@/lib/live";
import {
  DEFAULT_LIVE_AGENT_MODELS,
  LIVE_AGENT_PROVIDERS,
  checkNewAgent,
  createAgent,
  listAgents,
} from "@/lib/live-agents";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

// Owner-only: the AI guests added to this live session.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { sessionId: id, ownerOnly: true }, async () =>
    NextResponse.json({
      agents: await listAgents(sql, id),
      providers: LIVE_AGENT_PROVIDERS,
      default_models: DEFAULT_LIVE_AGENT_MODELS,
    }),
  );
}

// Owner-only: add an agent. Body: { display_name, provider, model, voice?, persona? }.
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  return liveRoute(req, { sessionId: id, ownerOnly: true }, async () => {
    const input = checkNewAgent(await req.json().catch(() => null));
    if ("error" in input) throw new LiveError(input.error, 400);
    return NextResponse.json({ agent: await createAgent(sql, id, input) }, { status: 201 });
  });
}
