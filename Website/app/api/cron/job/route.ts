import { NextResponse } from "next/server";
import type { Job } from "@/lib/jobs";
import { runJob } from "@/lib/run-job";
import { cloneRenderStep } from "@/lib/clone-render";

export const runtime = "nodejs";

// Called only by the queue consumer in worker.ts, with CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  const job = (await req.json().catch(() => null)) as Job | null;
  const valid =
    (job?.kind === "generate" && Boolean(job.runId) && Array.isArray(job.args)) ||
    (job?.kind === "audio" && Boolean(job.runId));
  if (!job || !valid) {
    return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  }
  // Episodes read in cloned voices record one short piece per job
  // (lib/clone-render.ts); everything else runs through runJob.
  if (job.kind === "audio" && job.episodeId) {
    try {
      await cloneRenderStep(job.episodeId, job.runId);
    } catch (err) {
      // The run is marked failed with the reason; retrying the message
      // wouldn't help, so it's acknowledged.
      console.error(`[clone-render] ${job.episodeId}: ${err instanceof Error ? err.message : String(err)}`);
    }
    return NextResponse.json({ ok: true });
  }
  await runJob(job);
  return NextResponse.json({ ok: true });
}
