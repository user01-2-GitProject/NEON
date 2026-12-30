import { NextResponse } from "next/server";
import { runsShows } from "@/lib/auth";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { savedExamples } from "@/lib/writer-examples";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The example scripts the writer learns from (docs/WRITER-EXAMPLES.md).
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (!runsShows(caller)) return NextResponse.json({ error: "Only NEON's owner or staff can see the example scripts." }, { status: 403 });
  return NextResponse.json({ examples: await savedExamples(sql) }, { headers: { "Cache-Control": "no-store" } });
}
