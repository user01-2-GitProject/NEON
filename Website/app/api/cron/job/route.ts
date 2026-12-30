import { NextResponse } from "next/server";
import type { Job } from "@/lib/jobs";
import { runJob } from "@/lib/run-job";
import { runChannel } from "@/lib/live-channel-runtime";
import { cloneRenderStep } from "@/lib/clone-render";
import { inLane } from "@/lib/audio-tools";

export const runtime = "nodejs";

// Called only by the queue consumer in worker.ts, with CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  const job = (await req.json().catch(() => null)) as Job | null;
  if (job?.kind === "live-channel") {
    // Never retried by the queue: the next heartbeat starts a fresh pass anyway.
    await runChannel({ wake: job.wake === true, force: job.force === true, lease: job.lease });
    return NextResponse.json({ ok: true });
  }
  const valid =
    (job?.kind === "generate" && Boolean(job.runId) && Array.isArray(job.args)) ||
    (job?.kind === "audio" && Boolean(job.runId)) ||
    (job?.kind === "narrate" && Boolean(job.episodeId));
  if (!job || !valid) {
    return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  }
  await inLane(job.lane, async () => {
    if (job.kind !== "audio" || !job.episodeId) return runJob(job);
    // A recording under way: one piece per message (lib/clone-render.ts).
    try {
      await cloneRenderStep(job.episodeId, job.runId, undefined, { lane: job.lane, tries: job.tries, seen: job.seen });
    } catch (err) {
      // The run is marked failed with the reason; retrying the message
      // wouldn't help, so it's acknowledged.
      console.error(`[audio] ${job.episodeId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  return NextResponse.json({ ok: true });
}
