import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { addMachine, changeMachine, stationBots } from "@/lib/machine-jobs";
import { readBody } from "@/lib/read-body";
import { mayUseDesk } from "@/lib/station-door";
import { handIn, judge, readDesk, saveWord } from "@/lib/station-desk";
import { HAND_IN_MAX } from "@/lib/station-hand-in";
import { voiceBreak } from "@/lib/station-voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { headers: { "Cache-Control": "private, no-store" } };
const no = (status: number, error: string) => NextResponse.json({ error }, { status, ...noStore });
const desk = async () => ({ ...(await readDesk(sql)), bots: await stationBots(sql) });

/** Everything on the station's desk. */
export async function GET() {
  if (!(await mayUseDesk())) return no(404, "Not found");
  return NextResponse.json(await desk(), noStore);
}

/** One thing a person does at the desk. Answers with the desk as it is after. */
export async function POST(req: Request) {
  if (!(await mayUseDesk())) return no(404, "Not found");
  // Another website can't send this content type without asking first.
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) return no(415, "That didn't come from our page.");
  const raw = await readBody(req, HAND_IN_MAX * 2);
  if (!raw) return no(413, "That's too much at once.");
  let it: Record<string, unknown>;
  try {
    it = JSON.parse(new TextDecoder().decode(raw)) as Record<string, unknown>;
  } catch {
    return no(400, "That didn't come through. Try again.");
  }
  const say = (v: unknown) => (typeof v === "string" ? v : "");
  try {
    let more: Record<string, unknown> = {};
    if (it.do === "hand-in") {
      const done = await handIn(sql, say(it.text), null);
      if (!done.ok) return NextResponse.json({ error: "That can't go in yet.", problems: done.problems }, { status: done.status, ...noStore });
      more = { done };
    } else if (it.do === "judge") {
      if (typeof it.up !== "boolean" || !(await judge(sql, say(it.id), it.up, say(it.word), say(it.reason)))) return no(404, "That isn't on the desk any more.");
      // The script is right now, so this is the moment it gets a voice.
      if (it.up) await voiceBreak(sql, say(it.id));
    } else if (it.do === "word") {
      if (!(await saveWord(sql, say(it.word), say(it.means)))) return no(400, "Give the word 1 to 40 letters.");
    } else if (it.do === "bot-key") {
      // One key at a time: a new one ends the old one.
      for (const bot of await stationBots(sql)) if (bot.enabled) await changeMachine(sql, bot.id, { enabled: false });
      more = { key: (await addMachine(sql, "Hermes", 0, "station")).key };
    } else if (it.do === "bot-off") {
      for (const bot of await stationBots(sql)) if (bot.enabled) await changeMachine(sql, bot.id, { enabled: false });
    } else return no(400, "Nothing to do.");
    return NextResponse.json({ ...more, desk: await desk() }, noStore);
  } catch (err) {
    return no(500, sanitizeError(err, "station desk"));
  }
}
