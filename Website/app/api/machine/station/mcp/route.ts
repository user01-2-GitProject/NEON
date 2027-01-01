import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { machineFor } from "@/lib/machine-jobs";
import { readBody } from "@/lib/read-body";
import { deskIsHere } from "@/lib/station-door";
import { HAND_IN_MAX } from "@/lib/station-hand-in";
import { answerMcp } from "@/lib/station-mcp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };
const no = (status: number, message: string) => NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }, { status, headers: noStore });

/** The station bot's door, as tools an agent can plug in (lib/station-mcp.ts).
 * The same key as ../route.ts, and the same limits on what it can do. */
export async function POST(req: Request) {
  if (!(await deskIsHere())) return no(404, "Not found");
  const bot = await machineFor(sql, req.headers.get("authorization"), "station");
  if (!bot) return no(401, "This key isn't right, or it is switched off.");
  const raw = await readBody(req, HAND_IN_MAX);
  if (!raw) return no(413, "That's too much at once. Hand in less at a time.");
  try {
    const answer = await answerMcp(sql, bot.id, new TextDecoder().decode(raw));
    return answer ? NextResponse.json(answer, { headers: noStore }) : new NextResponse(null, { status: 202, headers: noStore });
  } catch (err) {
    return no(500, sanitizeError(err, "station tools"));
  }
}

/** Nothing is pushed and no session is kept, so there is nothing to open or close. */
export async function GET() {
  if (!(await deskIsHere())) return no(404, "Not found");
  return new NextResponse(null, { status: 405, headers: { ...noStore, Allow: "POST" } });
}
export const DELETE = GET;
