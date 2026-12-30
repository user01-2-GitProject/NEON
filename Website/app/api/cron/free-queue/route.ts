import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { pumpFreeQueue } from "@/lib/free-queue";

export const runtime = "nodejs";

// Called every minute by worker.ts while someone is in line, with CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  return NextResponse.json({ started: await pumpFreeQueue(sql) });
}
