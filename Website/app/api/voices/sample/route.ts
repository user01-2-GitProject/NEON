import { NextResponse } from "next/server";
import { sanitizeError } from "@/lib/errors";
import { CASTING_VOICES } from "@/lib/four-questions";
import { voiceSampleLine } from "@/lib/preview";
import { getStorage } from "@/lib/storage";
import { synthesize } from "@/lib/tts";
import { sameVoice } from "@/lib/voices";

export const runtime = "nodejs";
export const maxDuration = 60;

/** The same words for every voice, so they compare fairly. Change them and the
 * version together, and every clip is made again once. */
const WORDS = voiceSampleLine("");
const VERSION = "v1";
const making = new Map<string, Promise<Buffer>>();

async function clip(voice: string): Promise<Buffer> {
  const key = `voice-samples/${VERSION}/${voice.replace(/[^\w-]+/g, "-")}`;
  const kept = await getStorage().getLiveTurn(key).catch(() => null);
  if (kept?.bytes.length) return kept.bytes;
  const { audio, contentType } = await synthesize(WORDS, voice);
  await getStorage().putLiveTurn(key, audio, contentType).catch((err) => { sanitizeError(err, "keep voice sample"); });
  return audio;
}

// GET /api/voices/sample?voice=edge:en-GB-ThomasNeural
// A few seconds of one free voice, to hear before picking it. Made once, then
// kept and replayed, so a press costs nothing and uses up no previews. Only the
// free voices anyone may pick: never a paid one, a clone or Sterling's.
export async function GET(req: Request) {
  const asked = new URL(req.url).searchParams.get("voice") ?? "";
  const voice = CASTING_VOICES.find((v) => sameVoice(v.id, asked))?.id;
  if (!voice) return NextResponse.json({ error: "There's no sample of that voice." }, { status: 404 });
  let audio: Buffer;
  try {
    const now = making.get(voice) ?? clip(voice).finally(() => making.delete(voice));
    making.set(voice, now);
    audio = await now;
  } catch (err) {
    sanitizeError(err, "voice sample");
    return NextResponse.json({ error: "That voice didn't play. Try again." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
  const headers: Record<string, string> = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=604800" };
  // iPhones only play audio they can ask for in parts.
  const part = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (part && Number(part[1]) < audio.length) {
    const from = Number(part[1]);
    const to = part[2] ? Math.min(Number(part[2]), audio.length - 1) : audio.length - 1;
    if (to >= from) return new Response(new Uint8Array(audio.subarray(from, to + 1)), { status: 206, headers: { ...headers, "Content-Range": `bytes ${from}-${to}/${audio.length}`, "Content-Length": String(to - from + 1) } });
  }
  return new Response(new Uint8Array(audio), { headers: { ...headers, "Content-Length": String(audio.length) } });
}
