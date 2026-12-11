import { NextResponse } from "next/server";
import { generateEpisode } from "@/lib/generate";
import type { Job } from "@/lib/jobs";
import { runGenerationInBackground } from "@/lib/run-generation";
import { runChannel } from "@/lib/live-channel-runtime";
import { cloneRenderStep } from "@/lib/clone-render";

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
  if (job?.kind === "audio" && job.runId && job.episodeId) {
    try {
      await cloneRenderStep(job.episodeId, job.runId);
    } catch (err) {
      // The run is marked failed with the reason; retrying the message
      // wouldn't help, so it's acknowledged.
      console.error(`[clone-render] ${job.episodeId}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return NextResponse.json({ ok: true });
  }
  if (job?.kind !== "generate" || !job.runId || !Array.isArray(job.args)) {
    return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  }
  const [showId, mode, scheduledRun, target, existingRunId] = job.args as Parameters<typeof generateEpisode>;
  await runGenerationInBackground(job.runId, () => generateEpisode(showId, mode, scheduledRun, target, existingRunId));
  return NextResponse.json({ ok: true });
}
