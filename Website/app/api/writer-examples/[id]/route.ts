import { NextResponse } from "next/server";
import { runsShows } from "@/lib/auth";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { MAX_EXAMPLES, readExample, saveExample, savedExamples } from "@/lib/writer-examples";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// Add, replace or switch off one example script (docs/WRITER-EXAMPLES.md).
// Owners and staff only: every member's show learns from these. There's no
// delete; send { "on": false } and the writer stops using it.
export async function PUT(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (!runsShows(caller)) return NextResponse.json({ error: "Only NEON's owner or staff can change the example scripts." }, { status: 403 });
  const { id } = await params;
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) return NextResponse.json({ error: "Name it with small letters, numbers and dashes, like ferry-gossip." }, { status: 400 });
  const raw = await req.text();
  if (raw.length > 12_000) return NextResponse.json({ error: "That's too long for one example." }, { status: 413 });
  let body: { text?: unknown; on?: unknown };
  try {
    body = JSON.parse(raw) as typeof body;
    if (!body || typeof body !== "object") throw new Error("not an object");
  } catch {
    return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  }
  const all = await savedExamples(sql);
  const before = all.find((e) => e.id === id);
  const text = typeof body.text === "string" ? body.text.trim() : before?.text;
  if (!text) return NextResponse.json({ error: "Send the example as { text }." }, { status: 400 });
  if (!before && all.length >= MAX_EXAMPLES) return NextResponse.json({ error: `There are ${MAX_EXAMPLES} examples already. Replace one instead.` }, { status: 409 });
  const { example, problems } = readExample(text);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });
  const saved = { id, text, on: typeof body.on === "boolean" ? body.on : before?.on ?? true };
  await saveExample(sql, saved);
  return NextResponse.json({ ...saved, title: example.title });
}
