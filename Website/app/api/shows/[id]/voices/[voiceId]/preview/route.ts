import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { clonePlanRefusal } from "@/lib/limits";
import { cloneForShow, speakCloned } from "@/lib/voice-clone-engine";
import { cloneForOwner } from "@/lib/voice-clone-access";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; voiceId: string }> };

const MAX_PREVIEW_CHARS = 400;
const SAMPLE_LINE = "Hi, it's me. This is how I'll sound reading the show. Let me know if anything sounds off.";

// Hear the cloned voice read a line: { text? } -> audio/mpeg. Owner only.
export async function POST(req: Request, { params }: Params) {
  const { id, voiceId } = await params;
  const clone = await cloneForOwner(req, id, voiceId);
  if (!clone) return NextResponse.json({ error: "We couldn't find that voice." }, { status: 404 });
  const refusal = await clonePlanRefusal(sql, id);
  if (refusal) return NextResponse.json({ error: refusal }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { text?: unknown };
  const text = (typeof body.text === "string" && body.text.trim() ? body.text.trim() : SAMPLE_LINE).slice(0, MAX_PREVIEW_CHARS);
  try {
    const audio = await speakCloned(text, await cloneForShow(sql, clone.id, id));
    return new Response(new Uint8Array(audio), { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  } catch (err) {
    return NextResponse.json({ error: sanitizeError(err, "voice clone preview") }, { status: 502 });
  }
}
