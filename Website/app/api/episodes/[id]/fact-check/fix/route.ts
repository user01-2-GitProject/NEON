import { NextResponse } from "next/server";
import { runsShows } from "@/lib/auth";
import { answerFixRequest, applyFlaggedChanges, requestFix } from "@/lib/council-runner";
import { sql } from "@/lib/db";
import { enqueueJob } from "@/lib/jobs";
import { claimNarrate, narrateEpisode, narrateState } from "@/lib/narrate-episode";
import { requireCaller } from "@/lib/require-caller";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };
const STATUS = { "not-found": 404, "no-script": 409, "no-notes": 409, "no-sources": 409, "no-change": 409, "no-request": 409, busy: 409, changed: 409, "no-key": 503, failed: 502 };

// The saved notes are applied to the script: fact-check notes ("Make these
// changes") or, with {"notes": "qa"}, QA notes ("Fix these issues").
// The owner's press leaves a request for Rockefeller and costs nothing;
// {"paid": true} has a paid model do it now. Staff answer the request with
// {"edits": [...]}. A factual edit of an episode already out waits for a fresh A before recording.
export async function POST(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { notes?: unknown; paid?: unknown; edits?: unknown } | null;
  const answering = body?.edits !== undefined;
  if (!(answering ? runsShows(caller) : caller.role === "owner" && caller.ownerApproved === true)) {
    return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  }
  const refuse = (outcome: { reason: keyof typeof STATUS; message: string }) =>
    NextResponse.json({ error: outcome.message }, { status: STATUS[outcome.reason] });
  const notes = body?.notes === "qa" ? "qa" : "fact-check";
  if (!answering && body?.paid !== true) {
    const asked = await requestFix(sql, id, caller.userId, notes);
    return asked.ok ? NextResponse.json({ request: asked.request }, { status: 202 }) : refuse(asked);
  }
  if ((await narrateState(id)).state === "running") {
    return NextResponse.json({ error: "The audio is being made right now. Try again when it's done." }, { status: 409 });
  }
  const outcome = answering ? await answerFixRequest(sql, id, body) : await applyFlaggedChanges(sql, id, caller.userId, notes);
  if (!outcome.ok) return refuse(outcome);
  const recording = outcome.needsRecording && await claimNarrate(id);
  if (recording) await enqueueJob({ kind: "narrate", episodeId: id, redo: true }, () => narrateEpisode(id, true));
  return NextResponse.json({ changes: outcome.changes, recording, waitingForReview: outcome.waitingForReview });
}
