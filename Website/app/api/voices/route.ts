import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { listFishVoices } from "@/lib/fish";
import { kokoroOpen } from "@/lib/kokoro";
import { usesNeonVoiceKeys } from "@/lib/limits";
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
  return NextResponse.json(
    {
      voices: voices.map((v) => ({ ...v, by: voiceBy(v.id) })),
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
