import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { enqueueJob } from "@/lib/jobs";
import { tendLine } from "@/lib/machine-jobs";
import { carryOn } from "@/lib/run-job";

export const runtime = "nodejs";

// Called every minute by worker.ts while anything is in the machines' line, with CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  const jobs = await tendLine(sql);
  for (const job of jobs) await enqueueJob(job, () => carryOn(job));
  return NextResponse.json({ sent: jobs.length });
}
