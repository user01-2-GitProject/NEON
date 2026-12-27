import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { stampDatedCovers } from "@/lib/dated-cover-draw";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

// Called only by the one-minute cron in worker.ts, with CRON_SECRET, and only
// when an episode is waiting for its dated cover (lib/dated-cover.ts).
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  const result = await stampDatedCovers(sql, getStorage());
  return NextResponse.json(result, { status: result.failed.length ? 500 : 200 });
}
