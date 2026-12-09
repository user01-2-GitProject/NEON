import { NextResponse } from "next/server";
import type { Job } from "@/lib/jobs";
import { runJob } from "@/lib/run-job";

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
  await runJob(job);
  return NextResponse.json({ ok: true });
}
