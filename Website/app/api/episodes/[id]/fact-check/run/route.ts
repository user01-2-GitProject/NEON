import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { runCrewForEpisode } from "@/lib/council-runner";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

// Owner presses "Run fact check crew": the built-in council checks the episode
// now. Only the owner's own episodes are found (404 otherwise).
export async function POST(req: Request, { params }: Params) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const { id } = await params;
  const outcome = await runCrewForEpisode(sql, id, caller.userId);
  if (outcome.ok) return NextResponse.json(outcome);
  const status = { "not-found": 404, "no-script": 409, "no-key": 503, failed: 502 }[outcome.reason];
  return NextResponse.json({ error: outcome.message }, { status });
}
