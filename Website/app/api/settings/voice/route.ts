import { NextResponse } from "next/server";
import {
  ASSEMBLYAI_MODELS,
  DEFAULT_ASSEMBLYAI_VOICE,
  DEFAULT_FISH_MODEL,
  DEFAULT_OPENAI_VOICE,
  FISH_MODELS,
  OPENAI_VOICES,
  SETTING_KEYS,
  TTS_PROVIDERS,
  getSettings,
  maskSecret,
  setSettings,
  ttsConfigFrom,
} from "@/lib/settings";
import { ownerId } from "@/lib/token-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function view() {
  const s = await getSettings();
  const cfg = ttsConfigFrom(s, process.env);
  const dbKey = s[SETTING_KEYS.openAiTtsApiKey] || null;
  const dbFishKey = s[SETTING_KEYS.fishApiKey] || null;
  const dbAssemblyKey = s[SETTING_KEYS.assemblyAiApiKey] || null;
  const dbElevenKey = s[SETTING_KEYS.elevenLabsApiKey] || null;
  return {
    provider: cfg.provider,
    openai_voice: cfg.openAiVoice,
    voices: OPENAI_VOICES,
    // The key itself is never returned: only whether it's set, where from, and a hint.
    openai_key_set: Boolean(cfg.openAiApiKey),
    openai_key_source: dbKey ? "settings" : process.env.OPENAI_API_KEY ? "env" : "none",
    openai_key_hint: maskSecret(dbKey),
    // Fish Audio: the site key (an owner's own key here, or FISH_API_KEY in
    // the environment) covers every user until bring-your-own-key mode is on.
    fish_key_set: Boolean(cfg.fishApiKey),
    fish_key_source: dbFishKey ? "settings" : process.env.FISH_API_KEY ? "env" : "none",
    fish_key_hint: maskSecret(dbFishKey),
    fish_model: cfg.fishModel,
    fish_models: FISH_MODELS,
    fish_byok_required: cfg.fishByokRequired,
    // AssemblyAI: one site key, a model, and any voice slug from their catalog.
    assemblyai_key_set: Boolean(cfg.assemblyAiApiKey),
    assemblyai_key_source: dbAssemblyKey ? "settings" : process.env.ASSEMBLYAI_API_KEY ? "env" : "none",
    assemblyai_key_hint: maskSecret(dbAssemblyKey),
    assemblyai_voice: cfg.assemblyAiVoice,
    assemblyai_model: cfg.assemblyAiModel,
    assemblyai_models: ASSEMBLYAI_MODELS,
    elevenlabs_key_set: Boolean(cfg.elevenLabsApiKey),
    elevenlabs_key_source: dbElevenKey ? "settings" : process.env.ELEVENLABS_API_KEY ? "env" : "none",
    elevenlabs_key_hint: maskSecret(dbElevenKey),
  };
}

const json = async () => NextResponse.json(await view(), { headers: { "Cache-Control": "no-store" } });

// Owner-only (browser session): voice settings for auto-narrated shows.
export async function GET() {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  return json();
}

export async function POST(req: Request) {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  const updates: Record<string, string | null> = {};

  if (body.provider !== undefined) {
    if (!TTS_PROVIDERS.includes(body.provider)) {
      return NextResponse.json({ error: `Pick a voice service: ${TTS_PROVIDERS.join(", ")}.` }, { status: 400 });
    }
    updates[SETTING_KEYS.ttsProvider] = body.provider;
  }
  if (body.openai_voice !== undefined) {
    if (!(OPENAI_VOICES as readonly string[]).includes(body.openai_voice)) {
      return NextResponse.json({ error: "We don't know that voice. Pick one from the list." }, { status: 400 });
    }
    updates[SETTING_KEYS.openAiTtsVoice] = body.openai_voice === DEFAULT_OPENAI_VOICE ? null : body.openai_voice;
  }
  if (body.fish_model !== undefined) {
    if (!(FISH_MODELS as readonly string[]).includes(body.fish_model)) {
      return NextResponse.json({ error: "We don't know that Fish Audio engine. Pick one from the list." }, { status: 400 });
    }
    updates[SETTING_KEYS.fishModel] = body.fish_model === DEFAULT_FISH_MODEL ? null : body.fish_model;
  }
  if (body.fish_byok_required !== undefined) {
    if (typeof body.fish_byok_required !== "boolean") {
      return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
    }
    updates[SETTING_KEYS.fishByokRequired] = body.fish_byok_required ? "1" : null;
  }
  if (body.clear_openai_api_key === true) {
    updates[SETTING_KEYS.openAiTtsApiKey] = null;
  } else if (typeof body.openai_api_key === "string" && body.openai_api_key.trim() !== "") {
    const key = body.openai_api_key.trim();
    if (key.length > 300 || /\s/.test(key)) return NextResponse.json({ error: "That doesn't look like a voice key. Copy the whole key from OpenAI and paste it again." }, { status: 400 });
    updates[SETTING_KEYS.openAiTtsApiKey] = key;
  }
  if (body.clear_fish_api_key === true) {
    updates[SETTING_KEYS.fishApiKey] = null;
  } else if (typeof body.fish_api_key === "string" && body.fish_api_key.trim() !== "") {
    const key = body.fish_api_key.trim();
    if (key.length > 300 || /\s/.test(key)) return NextResponse.json({ error: "That doesn't look like a Fish Audio key. Copy the whole key from Fish Audio and paste it again." }, { status: 400 });
    updates[SETTING_KEYS.fishApiKey] = key;
  }
  if (body.assemblyai_model !== undefined) {
    if (!(ASSEMBLYAI_MODELS as readonly string[]).includes(body.assemblyai_model)) {
      return NextResponse.json({ error: "We don't know that AssemblyAI model. Pick one from the list." }, { status: 400 });
    }
    updates[SETTING_KEYS.assemblyAiModel] = body.assemblyai_model;
  }
  if (body.assemblyai_voice !== undefined) {
    if (typeof body.assemblyai_voice !== "string") {
      return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
    }
    const voice = body.assemblyai_voice.trim();
    if (voice.length > 100 || /\s/.test(voice)) {
      return NextResponse.json({ error: "That doesn't look like an AssemblyAI voice id. Copy the slug from the AssemblyAI voice catalog." }, { status: 400 });
    }
    updates[SETTING_KEYS.assemblyAiVoice] = voice === DEFAULT_ASSEMBLYAI_VOICE || voice === "" ? null : voice;
  }
  if (body.clear_assemblyai_api_key === true) {
    updates[SETTING_KEYS.assemblyAiApiKey] = null;
  } else if (typeof body.assemblyai_api_key === "string" && body.assemblyai_api_key.trim() !== "") {
    const key = body.assemblyai_api_key.trim();
    if (key.length > 300 || /\s/.test(key)) return NextResponse.json({ error: "That doesn't look like an AssemblyAI key. Copy the whole key from AssemblyAI and paste it again." }, { status: 400 });
    updates[SETTING_KEYS.assemblyAiApiKey] = key;
  }
  if (body.clear_elevenlabs_api_key === true) {
    updates[SETTING_KEYS.elevenLabsApiKey] = null;
  } else if (typeof body.elevenlabs_api_key === "string" && body.elevenlabs_api_key.trim() !== "") {
    const key = body.elevenlabs_api_key.trim();
    if (key.length > 300 || /\s/.test(key)) return NextResponse.json({ error: "That doesn't look like an ElevenLabs key. Copy the whole key from ElevenLabs and paste it again." }, { status: 400 });
    updates[SETTING_KEYS.elevenLabsApiKey] = key;
  }

  if (Object.keys(updates).length) await setSettings(updates);
  return json();
}
