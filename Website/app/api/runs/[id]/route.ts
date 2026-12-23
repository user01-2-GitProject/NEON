import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { reapStuckRuns } from "@/lib/reap-runs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  await reapStuckRuns();
  const { id } = await params;
  const rows = (await sql`
    select r.status, r.model, r.error, r.episode_id, r.started_at, r.finished_at
    from runs r join shows s on s.id = r.show_id
    where r.id = ${id}
      and (s.user_id = ${caller.userId} or (${caller.role} = 'owner' and ${caller.ownerApproved}))
  `) as {
    status: string;
    model: string | null;
    error: string | null;
    episode_id: string | null;
    started_at: string;
    finished_at: string | null;
  }[];
  const run = rows[0];
  if (!run) return NextResponse.json({ error: "We couldn't find that run." }, { status: 404 });

  // What OpenRouter billed for each step. Owners only: members see no costs.
  const costs = caller.role === "owner" && caller.ownerApproved
    ? await sql`
        select job, model, count(*) as calls, sum(usd) as usd
        from llm_calls where run_id = ${id} group by job, model order by job, model
      `
    : null;

  return NextResponse.json({
    status: run.status,
    model: run.model,
    error: run.error,
    episodeId: run.episode_id,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    ...(costs ? { costs } : {}),
  });
}
