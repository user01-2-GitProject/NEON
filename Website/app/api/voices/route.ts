import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { listFishVoices } from "@/lib/fish";
import { kokoroOpen } from "@/lib/kokoro";
import { usesNeonVoiceKeys } from "@/lib/limits";
import { ownerId } from "@/lib/token-owner";
import { saveVoiceWords, voiceWords, wordsFrom } from "@/lib/voice-words";
import { getMembershipConfig } from "@/lib/membership";
import { myVoices, personalVoiceKey, voiceKeyStatus } from "@/lib/personal-voice-keys";
import { resolveTtsConfig } from "@/lib/settings";
import { HOST_PRESETS, VOICE_CATALOG, needsOwnKey, reservedFor, voiceBy, type CatalogVoice } from "@/lib/voices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every voice a show can use, plus the one-tap hosts, for pickers (the setup
// wizard's host step and voice preview). Free voices come first. `available`
// says which sources can actually speak right now: OpenAI needs a key, Edge
// needs nothing, and Kokoro is left out until it is switched on (lib/kokoro.ts),
// so nobody picks a voice that can't talk. `by` names who made each voice: show it.
//
// Fish Audio voices are Fish's whole public library, fetched live (and
// cached) whenever a Fish key can speak for this caller — their own key, or
// the site key unless bring-your-own-key mode is on. Without a key they are
// left out too; `fish.byok_required` tells the picker when the fix is the
// user adding their own key.
export async function GET(req: Request) {
  const cfg = await resolveTtsConfig();
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  const personal = caller ? (await voiceKeyStatus(caller.userId)).saved : {};
  // Members on every plan use paid voices with their own key; owners use the site's.
  const siteKeys = caller ? await usesNeonVoiceKeys(sql, caller.userId) : false;
  const fishKey = personal.fish && caller
    ? await personalVoiceKey(caller.userId, "fish").catch(() => null)
    : siteKeys && !cfg.fishByokRequired ? cfg.fishApiKey : null;
  const { machineShows } = await getMembershipConfig();
  const available = {
    edge: true,
    openai: Boolean(personal.openai || (siteKeys && cfg.openAiApiKey)),
    assemblyai: Boolean(personal.assemblyai || (siteKeys && cfg.assemblyAiApiKey)),
    elevenlabs: Boolean(personal.elevenlabs || (siteKeys && cfg.elevenLabsApiKey)),
    kokoro: await kokoroOpen(),
    // NEON's own machines: owners only until they read everyone's shows.
    pocket: machineShows.includes("all") || (machineShows.length > 0 && caller?.role === "owner" && caller.ownerApproved),
    fish: Boolean(fishKey),
  };
  let voices: CatalogVoice[] = VOICE_CATALOG.filter((v) =>
    (available.kokoro || v.source !== "kokoro") &&
    (available.pocket || v.source !== "pocket") &&
    !reservedFor(v.id) &&
    (siteKeys || !needsOwnKey(v.id, personal))
  );
  if (fishKey) {
    try {
      voices = [...voices, ...(await listFishVoices(fishKey))];
    } catch {
      // Fish unreachable: the picker just doesn't offer Fish voices.
      available.fish = false;
    }
  }
  const own = await voiceWords(sql);
  return NextResponse.json(
    {
      voices: voices.map((v) => ({ ...v, ...(own[v.id] ? { sounds: own[v.id] } : {}), by: voiceBy(v.id) })),
      // The owner's own words, also for voices this caller can't pick.
      words: own,
      can_describe: caller?.role === "owner" && caller.ownerApproved === true,
      site_keys: siteKeys,
      personal,
      mine: caller ? await myVoices(caller.userId) : [],
      hosts: HOST_PRESETS,
      available,
      default_provider: cfg.provider,
      fish: {
        byok_required: !siteKeys || cfg.fishByokRequired,
        key_set: Boolean(fishKey),
        own_key: Boolean(personal.fish),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

// PATCH { id, words: "deep, raspy" }, owners only: their own words for a voice.
// Empty brings the built-in ones back.
export async function PATCH(req: Request) {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { id?: unknown; words?: unknown } | null;
  const words = wordsFrom(body?.words);
  if (!words) return NextResponse.json({ error: "Up to 6 words, with commas between them." }, { status: 400 });
  if (typeof body?.id !== "string" || !(await saveVoiceWords(sql, body.id, words))) return NextResponse.json({ error: "We don't know that voice." }, { status: 404 });
  return NextResponse.json({ id: body.id, sounds: words.length ? words : VOICE_CATALOG.find((v) => v.id === body.id)?.sounds ?? [] });
}
