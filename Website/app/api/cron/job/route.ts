import { NextResponse } from "next/server";
import { generateEpisode } from "@/lib/generate";
import type { Job } from "@/lib/jobs";
import { runGenerationInBackground } from "@/lib/run-generation";

export const runtime = "nodejs";

// Called only by the queue consumer in worker.ts, with CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  const job = (await req.json().catch(() => null)) as Job | null;
  if (job?.kind !== "generate" || !job.runId || !Array.isArray(job.args)) {
    return NextResponse.json({ error: "Unknown job." }, { status: 400 });
  }
  const [showId, mode, scheduledRun, target, existingRunId] = job.args as Parameters<typeof generateEpisode>;
  await runGenerationInBackground(job.runId, () => generateEpisode(showId, mode, scheduledRun, target, existingRunId));
  return NextResponse.json({ ok: true });
}
