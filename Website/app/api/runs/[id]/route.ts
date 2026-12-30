import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { makingRun } from "@/lib/free-queue";
import { getMembershipConfig } from "@/lib/membership";
import { reapStuckRuns } from "@/lib/reap-runs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  await reapStuckRuns();
  const { id } = await params;
  const rows = (await sql`
    select r.status, r.model, r.error, r.episode_id, r.started_at, r.finished_at, r.resources,
      r.status = 'failed' and r.tts_provider = 'queued'
        and exists (select 1 from generation_charges g where g.run_id = r.id)
        and exists (select 1 from episodes e where e.id = r.episode_id and e.status = 'draft' and e.audio_url is null) as can_resume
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
    resources: string | null;
    can_resume: unknown;
  }[];
  const run = rows[0];
  if (!run) return NextResponse.json({ error: "We couldn't find that run." }, { status: 404 });

  // What OpenRouter billed for each step. Owners only: members see no costs.
  const costs = caller.role === "owner" && caller.ownerApproved
    ? await sql`
        select job, model, count(*) as calls, sum(usd) as usd
        from llm_calls where run_id = ${id} and characters is null group by job, model order by job, model
      `
    : null;

  // Waiting in line, or being made (docs/MEMBERSHIP-CONTRACT.md, section 4).
  // `status` says "running" for both, so pages that only know that keep watching.
  const making = run.status === "running" || run.status === "queued" ? await makingRun(sql, id, await getMembershipConfig()) : null;

  return NextResponse.json({
    status: making ? "running" : run.status,
    state: making?.state ?? run.status,
    kind: run.resources === "premium" ? "premium" : "standard",
    position: making?.position ?? null,
    waiting_for: making?.waiting_for ?? null,
    next_try_at: making?.next_try_at ?? null,
    // The script is there and only the reading stopped: POST …/resume finishes it.
    can_resume: Boolean(run.can_resume),
    model: run.model,
    error: run.error,
    episodeId: run.episode_id,
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    ...(costs ? { costs } : {}),
  });
}
