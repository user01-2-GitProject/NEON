import { runsShows } from "@/lib/auth";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { friendlyGenerateError, sanitizeError } from "@/lib/errors";
import { checkGeneration } from "@/lib/limits";
import { runJob } from "@/lib/run-job";
import { enqueueJob, type Job } from "@/lib/jobs";
import { makeMemberEpisode } from "@/lib/member-episode";
import { liveMemberships } from "@/lib/membership";
import { callerCanManageShow } from "@/lib/show-access";

export const runtime = "nodejs";
// Script and automatic audio run in the background.
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  // Members generate only for their own shows (owners for any). Same 404 as a
  // missing show so the check never confirms someone else's show exists.
  if (!(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  // One episode at a time per show: a second tap returns the run in progress.
  const active = (await sql`
    select id from runs where show_id = ${id} and status in ('running', 'queued') and scheduled_for is null
    order by started_at desc limit 1
  `) as { id: string }[];
  if (active[0]) return NextResponse.json({ runId: active[0].id, already: true }, { status: 202 });
  // Memberships on: the plan's allowance, and a place in line for a free one.
  // NEON's own team makes episodes the way it always has.
  const memberships = runsShows(caller) ? null : await liveMemberships();
  if (memberships) return makeMemberEpisode(req, id, caller.userId, memberships);
  // Cost guardrail: owners are unlimited, everyone else has a monthly cap.
  const decision = await checkGeneration(sql, {
    userId: caller.userId,
    isOwner: runsShows(caller),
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
    // Save the script first, then make the audio on the server too (finishAudio),
    // so the episode finishes even if the phone that asked for it locks or
    // reloads. A page that is still open can keep POSTing { runId } to
    // /api/episodes/[episodeId]/audio: while the server holds the audio lease
    // that answers "not done yet" without voicing anything twice.
    const job: Job = { kind: "generate", runId, args: [id, "external", undefined, undefined, runId], finishAudio: true };
    await enqueueJob(job, () => runJob(job));
    return NextResponse.json({ runId }, { status: 202 });
  } catch (err) {
    sanitizeError(err, "generateEpisode"); // logs the full details and reports to Sentry
    const { message, status } = friendlyGenerateError(err);
    return NextResponse.json({ error: message }, { status });
  }
}
