import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { lineUpSample, machineFor, takeNext, voicesIn } from "@/lib/machine-jobs";
import { readBody } from "@/lib/read-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

// POST { voices: ["bookworm", ...] }, with the machine's own key. `copies: true`
// from a machine that can also copy a voice from a clip (../clips/[id]).
// The next piece to read aloud: { id, claim, voice, text }, or 204 when there is
// nothing. Asking again gives back a piece it hadn't finished.
export async function POST(req: Request) {
  const machine = await machineFor(sql, req.headers.get("authorization"));
  if (!machine) return NextResponse.json({ error: "This machine's key isn't right, or it is switched off." }, { status: 401, headers: noStore });
  const raw = await readBody(req, 64 * 1024);
  let body: unknown = null;
  try {
    body = raw && JSON.parse(new TextDecoder().decode(raw));
  } catch {
    // Handled below: no voices, no work.
  }
  const voices = voicesIn(body);
  if (!voices.length) return NextResponse.json({ error: "Say which voices this machine has." }, { status: 400, headers: noStore });
  const copies = (body as { copies?: unknown }).copies === true;
  let work = await takeNext(sql, machine, voices, copies);
  if (!work && (await lineUpSample(sql, voices))) work = await takeNext(sql, machine, voices, copies);
  return work ? NextResponse.json(work, { headers: noStore }) : new NextResponse(null, { status: 204, headers: noStore });
}
