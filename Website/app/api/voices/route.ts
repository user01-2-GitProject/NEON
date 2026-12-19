import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { listFishVoices } from "@/lib/fish";
import { voicePlanOf } from "@/lib/limits";
import { myVoices, personalVoiceKey, voiceKeyStatus } from "@/lib/personal-voice-keys";
import { resolveLightsVoices, resolveTtsConfig } from "@/lib/settings";
import { HOST_PRESETS, VOICE_CATALOG, planCovers, reservedFor, voicePlanNeeded, type CatalogVoice } from "@/lib/voices";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every voice a show can use, plus the one-tap hosts, for pickers (the setup
// wizard's host step and voice preview). Free voices come first. `available`
// says which sources can actually speak right now: OpenAI needs a key, Kokoro
// needs a reachable local voice server, Edge needs nothing. Kokoro voices are
// left out when no local server is set, so nobody picks a voice that can't talk.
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
  const plan = caller ? await voicePlanOf(sql, caller.userId) : "free";
  const fishKey = personal.fish && caller
    ? await personalVoiceKey(caller.userId, "fish").catch(() => null)
    : plan === "glow" && !cfg.fishByokRequired ? cfg.fishApiKey : null;
  const lightsVoices = await resolveLightsVoices();
  const paidPlan = plan !== "free";
  const available = {
    edge: true,
    openai: Boolean(personal.openai || (paidPlan && cfg.openAiApiKey)),
    assemblyai: Boolean(personal.assemblyai || (paidPlan && cfg.assemblyAiApiKey)),
    elevenlabs: Boolean(personal.elevenlabs || (paidPlan && cfg.elevenLabsApiKey)),
    kokoro: Boolean(process.env.LOCAL_TTS_URL),
    fish: Boolean(fishKey),
  };
  let voices: CatalogVoice[] = VOICE_CATALOG.filter((v) =>
    (available.kokoro || v.source !== "kokoro") &&
    !reservedFor(v.id) &&
    planCovers(plan, voicePlanNeeded(v.id, personal, lightsVoices))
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
      voices,
      plan,
      personal,
      // Paid voices NEON Lights includes; every other paid voice is NEON Glow.
      lights_voices: lightsVoices,
      mine: caller ? await myVoices(caller.userId) : [],
      hosts: HOST_PRESETS,
      available,
      default_provider: cfg.provider,
      fish: {
        byok_required: plan !== "glow" || cfg.fishByokRequired,
        key_set: Boolean(fishKey),
        own_key: Boolean(personal.fish),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
