import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { generateEpisode } from "@/lib/generate";
import { friendlyGenerateError, sanitizeError } from "@/lib/errors";
import { checkGeneration } from "@/lib/limits";
import { runGenerationInBackground } from "@/lib/run-generation";
import { enqueueJob } from "@/lib/jobs";
import { callerCanManageShow } from "@/lib/show-access";

export const runtime = "nodejs";
// Script generation runs in the background; TTS uses the longer audio route.
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  // Members generate only for their own shows (owners for any). Same 404 as a
  // missing show so the check never confirms someone else's show exists.
  if (!(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  // One episode at a time per show: a second tap returns the run in progress.
  const active = (await sql`
    select id from runs where show_id = ${id} and status = 'running' and scheduled_for is null
    order by started_at desc limit 1
  `) as { id: string }[];
  if (active[0]) return NextResponse.json({ runId: active[0].id, already: true }, { status: 202 });
  // Cost guardrail: owners are unlimited, everyone else has a daily cap.
  const decision = await checkGeneration(sql, {
    userId: caller.userId,
    isOwner: caller.role === "owner" && caller.ownerApproved,
  });
  if (!decision.allowed) return NextResponse.json({ error: decision.reason }, { status: 429 });
  try {
    // Claim the show's one manual run in a single statement, so a tap in the
    // app and a click on the website at the same moment can't both start one.
    const runs = (await sql`
      insert into runs (show_id, status)
      select ${id}, 'running'
      where not exists (
        select 1 from runs where show_id = ${id} and status = 'running' and scheduled_for is null
      )
      returning id
    `) as { id: string }[];
    if (!runs[0]) {
      const winner = (await sql`
        select id from runs where show_id = ${id} and status = 'running' and scheduled_for is null
        order by started_at desc limit 1
      `) as { id: string }[];
      if (winner[0]) return NextResponse.json({ runId: winner[0].id, already: true }, { status: 202 });
      return NextResponse.json({ error: "Couldn't start that episode. Try again." }, { status: 503 });
    }
    const runId = runs[0].id;
    // Save the script first. For auto narration, the client then POSTs
    // { runId } to /api/episodes/[episodeId]/audio until it returns complete: true.
    await enqueueJob(
      { kind: "generate", runId, args: [id, "external", undefined, undefined, runId] },
      () => runGenerationInBackground(runId, () => generateEpisode(id, "external", undefined, undefined, runId)),
    );
    return NextResponse.json({ runId }, { status: 202 });
  } catch (err) {
    sanitizeError(err, "generateEpisode"); // logs the full details and reports to Sentry
    const { message, status } = friendlyGenerateError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
