import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { applyFlaggedChanges } from "@/lib/council-runner";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { enqueueJob } from "@/lib/jobs";
import { claimNarrate, narrateEpisode, narrateState } from "@/lib/narrate-episode";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

// Owner presses "Make these changes" (fact-check notes) or, with {"notes": "qa"},
// "Fix these issues" (QA notes): the saved notes are applied to the script. An episode that is already out is then recorded again.
export async function POST(req: Request, { params }: Params) {
  const caller = await currentCaller({ session: await auth(), authHeader: null, db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { notes?: unknown } | null;
  if ((await narrateState(id)).state === "running") {
    return NextResponse.json({ error: "The audio is being made right now. Try again when it's done." }, { status: 409 });
  }
  const outcome = await applyFlaggedChanges(sql, id, caller.userId, body?.notes === "qa" ? "qa" : "fact-check");
  if (!outcome.ok) {
    const status = { "not-found": 404, "no-script": 409, "no-notes": 409, "no-sources": 409, "no-change": 409, changed: 409, "no-key": 503, failed: 502 }[outcome.reason];
    return NextResponse.json({ error: outcome.message }, { status });
  }
  const recording = outcome.needsRecording && await claimNarrate(id);
  if (recording) await enqueueJob({ kind: "narrate", episodeId: id, redo: true }, () => narrateEpisode(id, true));
  return NextResponse.json({ changes: outcome.changes, recording });
}
