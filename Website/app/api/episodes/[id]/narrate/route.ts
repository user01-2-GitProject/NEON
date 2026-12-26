import { NextResponse } from "next/server";
import { runsShows } from "@/lib/auth";
import { requireCaller } from "@/lib/require-caller";
import { enqueueJob, type Job } from "@/lib/jobs";
import { claimNarrate, correctionApproved, loadNarrateEpisode, narrateEpisode, narrateState } from "@/lib/narrate-episode";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

// "Make audio": voice an episode that has a script but no audio yet (for
// example when the voice step failed during generation). With {"redo": true}
// it replaces existing audio, e.g. after the show's voice or script changed.
// Owner-only, like every non-GET /api route (middleware).
//
// The audio is made on the server (lib/narrate-episode.ts), so it finishes
// even if the page is closed. POST answers 202 straight away; GET says
// whether it is still running or why it failed.
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const body = (await req.json().catch(() => ({}))) as { redo?: unknown };
  const redo = body?.redo === true;
  const ep = await loadNarrateEpisode(id);
  if (!ep) return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  if (!(runsShows(caller) || (ep.user_id && ep.user_id === caller.userId))) {
    return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  }
  if (ep.audio_url && !redo) return NextResponse.json({ error: "This episode already has audio" }, { status: 409 });
  if (!ep.script?.trim()) return NextResponse.json({ error: "This episode has no script to read" }, { status: 400 });

  if (ep.pending_correction && !correctionApproved(ep)) return NextResponse.json({ error: "The corrected script needs a fresh A before replacing the audio." }, { status: 409 });

  if (!(await claimNarrate(id))) return NextResponse.json({ queued: true, already: true }, { status: 202 });
  const correction = ep.pending_correction ?? undefined;
  const job: Job = { kind: "narrate", episodeId: id, redo, ...(correction ? { correction } : {}) };
  await enqueueJob(job, () => narrateEpisode(id, redo, { correction }));
  return NextResponse.json({ queued: true }, { status: 202 });
}

export async function GET(_req: Request, { params }: Params) {
  const { id } = await params;
  return NextResponse.json(await narrateState(id));
}
