import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { machineFor } from "@/lib/machine-jobs";
import { readBody } from "@/lib/read-body";
import { deskIsHere } from "@/lib/station-door";
import { forBots, handIn } from "@/lib/station-desk";
import { HAND_IN_MAX } from "@/lib/station-hand-in";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const answer = (status: number, body: unknown) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const wrongKey = () => answer(401, { error: "This key isn't right, or it is switched off." });

// The station bot's door: the same kind of key as NEON's voice machines, but one
// that opens only this. GET: the words, what exists, and the notes on its work.
export async function GET(req: Request) {
  if (!(await deskIsHere())) return answer(404, { error: "Not found" });
  if (!(await machineFor(sql, req.headers.get("authorization"), "station"))) return wrongKey();
  return answer(200, await forBots(sql));
}

// POST: hand something in (lib/station-hand-in.ts). It always waits for a person.
export async function POST(req: Request) {
  if (!(await deskIsHere())) return answer(404, { error: "Not found" });
  const bot = await machineFor(sql, req.headers.get("authorization"), "station");
  if (!bot) return wrongKey();
  const raw = await readBody(req, HAND_IN_MAX);
  if (!raw) return answer(413, { error: "That's too much at once.", problems: ["Hand in less at a time."] });
  try {
    const done = await handIn(sql, new TextDecoder().decode(raw), bot.id);
    if (!done.ok) return answer(done.status, { error: "Nothing was handed in.", problems: done.problems });
    return answer(201, { added: done.added, already_had: done.same, words: done.words, worth_a_look: done.flags, next: "It waits for Jimmy. Ask for the notes later." });
  } catch (err) {
    return answer(500, { error: sanitizeError(err, "station hand-in") });
  }
}
