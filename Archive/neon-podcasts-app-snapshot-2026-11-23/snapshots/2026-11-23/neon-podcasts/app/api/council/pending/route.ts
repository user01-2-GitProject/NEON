import { NextResponse, type NextRequest } from "next/server";
import { sql } from "@/lib/db";
import { getAgentShowIds } from "@/lib/agent-auth";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  try {
    const showIds = await getAgentShowIds(req);
    if (!showIds) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const requestedShowId = req.nextUrl.searchParams.get("show_id");
    if (requestedShowId && !showIds.includes(requestedShowId)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }

    const pending = await sql`
      select e.id as episode_id, r.id as run_id, e.script, r.briefing_snapshot
      from episodes e join runs r on r.episode_id = e.id
      where e.script <> ''
        and e.show_id = any(${requestedShowId ? [requestedShowId] : showIds}::uuid[])
        and (r.fact_check is null or case
          when jsonb_typeof(r.fact_check->'agent_models') = 'array'
            then jsonb_array_length(r.fact_check->'agent_models') < 3
          when jsonb_typeof(r.fact_check->'agent_notes') = 'array'
            then jsonb_array_length(r.fact_check->'agent_notes') < 2
          else true
        end)
      order by r.started_at asc
    ` as { episode_id: string; run_id: string; script: string; briefing_snapshot: string | null }[];
    return NextResponse.json(pending);
  } catch {
    return NextResponse.json({ error: "Unable to load pending checks" }, { status: 500 });
  }
}
