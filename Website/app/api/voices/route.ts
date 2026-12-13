import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { listFishVoices } from "@/lib/fish";
import { voicePlanOf } from "@/lib/limits";
import { resolveFishKey, resolveTtsConfig } from "@/lib/settings";
import { HOST_PRESETS, VOICE_CATALOG, type CatalogVoice } from "@/lib/voices";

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
  const fishKey = await resolveFishKey(caller?.userId ?? null);
  const plan = caller ? await voicePlanOf(sql, caller.userId) : "free";
  const available = {
    edge: true,
    openai: Boolean(cfg.openAiApiKey),
    kokoro: Boolean(process.env.LOCAL_TTS_URL),
    fish: Boolean(fishKey.apiKey),
  };
  let voices: CatalogVoice[] = VOICE_CATALOG.filter((v) => available.kokoro || v.source !== "kokoro");
  if (fishKey.apiKey) {
    try {
      voices = [...voices, ...(await listFishVoices(fishKey.apiKey))];
    } catch {
      // Fish unreachable: the picker just doesn't offer Fish voices.
      available.fish = false;
    }
  }
  return NextResponse.json(
    {
      voices,
      plan,
      hosts: HOST_PRESETS,
      available,
      default_provider: cfg.provider,
      fish: {
        byok_required: fishKey.byokRequired,
        key_set: Boolean(fishKey.apiKey),
        own_key: fishKey.ownKey,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
