import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { cloneForOwner } from "@/lib/voice-clone-access";
import { CLONE_PREFIX, coerceSettings, deleteSample, getSample, publicClone, retireClone } from "@/lib/voice-clones";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string; voiceId: string }> };

const NOT_FOUND = { error: "We couldn't find that voice." };

// The original recording, for the owner to listen back. Never public.
export async function GET(req: Request, { params }: Params) {
  const { id, voiceId } = await params;
  const clone = await cloneForOwner(req, id, voiceId);
  if (!clone) return NextResponse.json(NOT_FOUND, { status: 404 });
  const sample = await getSample(clone.sample_key);
  if (!sample) return NextResponse.json({ error: "The recording is missing. Upload it again." }, { status: 404 });
  return new Response(sample.bytes, {
    headers: { "Content-Type": sample.contentType, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
  });
}

// Tune how the voice reads: { settings: { exaggeration, cfgWeight, temperature } }.
export async function PATCH(req: Request, { params }: Params) {
  const { id, voiceId } = await params;
  const clone = await cloneForOwner(req, id, voiceId);
  if (!clone) return NextResponse.json(NOT_FOUND, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { settings?: unknown };
  const settings = coerceSettings({ ...clone.settings, ...(body.settings && typeof body.settings === "object" ? body.settings : {}) });
  await sql`update voice_clones set settings = ${JSON.stringify(settings)} where id = ${clone.id}`;
  return NextResponse.json({ voice: publicClone({ ...clone, settings }) });
}

// Remove the voice: the recording is deleted; the consent record is kept.
// Refused while a host still uses it, so an episode never fails on a missing voice.
export async function DELETE(req: Request, { params }: Params) {
  const { id, voiceId } = await params;
  const clone = await cloneForOwner(req, id, voiceId);
  if (!clone) return NextResponse.json(NOT_FOUND, { status: 404 });
  const voice = `${CLONE_PREFIX}${clone.id}`;
  const shows = (await sql`select voice_id, hosts from shows where id = ${id}`) as {
    voice_id: string | null;
    hosts: { name: string; voice: string }[] | null;
  }[];
  const show = shows[0];
  const user = show?.hosts?.find((h) => (h.voice || "").toLowerCase() === voice);
  if (show && (user || (show.voice_id || "").toLowerCase() === voice)) {
    return NextResponse.json(
      { error: `${user?.name || "A host"} still reads in this voice. Pick another voice for them in the show's settings first.`, in_use: true },
      { status: 409 },
    );
  }
  await retireClone(sql, clone.id);
  await deleteSample(clone.sample_key).catch(() => {});
  return NextResponse.json({ ok: true });
}
