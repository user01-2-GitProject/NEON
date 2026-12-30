import { sql } from "@/lib/db";
import { forMember } from "@/lib/resources";
import { BACKUP_KEY_SETTING, KEY_SLOT_SETTING, pickOpenRouterKey, type KeySlot } from "@/lib/openrouter-key";

export type LlmProvider = "anthropic" | "openrouter";

// Keys we store in app_settings. Keep this list small and explicit.
export const SETTING_KEYS = {
  llmProvider: "llm_provider",
  openRouterApiKey: "openrouter_api_key",
  // Locked backup key and the manual switch between the two (lib/openrouter-key.ts).
  openRouterApiKeyBackup: BACKUP_KEY_SETTING,
  openRouterKeySlot: KEY_SLOT_SETTING,
  openRouterModel: "openrouter_model",
  ttsProvider: "tts_provider",
  openAiTtsApiKey: "openai_tts_api_key",
  openAiTtsVoice: "openai_tts_voice",
  openAiTtsModel: "openai_tts_model",
  fishApiKey: "fish_api_key",
  fishModel: "fish_tts_model",
  fishByokRequired: "fish_byok_required",
  assemblyAiApiKey: "assemblyai_api_key",
  assemblyAiVoice: "assemblyai_tts_voice",
  assemblyAiModel: "assemblyai_tts_model",
  elevenLabsApiKey: "elevenlabs_api_key",
} as const;

// "edge" = free Microsoft Edge voices (no key). See lib/voices.ts.
export type TtsProvider = "openai" | "elevenlabs" | "local" | "edge" | "fish" | "assemblyai";
export const TTS_PROVIDERS: TtsProvider[] = ["openai", "elevenlabs", "local", "edge", "fish", "assemblyai"];

// AssemblyAI's TTS models (assemblyai.com/docs/tts). tts-1-1 is the default and
// speaks all 25 languages; tts-1 speaks six. Voices are library slugs
// ("aai-kyla"); the catalog lives in the AssemblyAI dashboard.
export const ASSEMBLYAI_MODELS = ["assemblyai-tts-1-1", "assemblyai-tts-1"] as const;
export const DEFAULT_ASSEMBLYAI_MODEL = "assemblyai-tts-1-1";
export const DEFAULT_ASSEMBLYAI_VOICE = "aai-kyla";

// Fish Audio engines, selected with the `model` header on POST /v1/tts
// (docs.fish.audio OpenAPI spec). s3-pro is Fish's recommended default.
export const FISH_MODELS = [
  "s3-pro", "s3-pro-free", "s2.1-pro", "s2.1-pro-free", "s2-pro", "drama-3", "s1",
] as const;
export const DEFAULT_FISH_MODEL = "s3-pro";

// OpenAI's built-in speech voices. A show voice_id outside this list (e.g. a
// local cloned-voice name) falls back to the default voice with OpenAI.
export const OPENAI_VOICES = [
  "alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse",
] as const;
export const DEFAULT_OPENAI_VOICE = "alloy";
export const DEFAULT_OPENAI_TTS_MODEL = "gpt-4o-mini-tts";

// Read all settings as a plain map. Tolerant of a missing table (returns {})
// so the app still works before the migration has run.
export async function getSettings(): Promise<Record<string, string>> {
  try {
    const rows = (await sql`select key, value from app_settings`) as {
      key: string;
      value: string | null;
    }[];
    const out: Record<string, string> = {};
    for (const r of rows) if (r.value != null && r.value !== "") out[r.key] = r.value;
    return out;
  } catch {
    return {};
  }
}

// Upsert (string) or delete (null) a batch of settings.
export async function setSettings(entries: Record<string, string | null>): Promise<void> {
  for (const [key, value] of Object.entries(entries)) {
    if (value === null) {
      await sql`delete from app_settings where key = ${key}`;
    } else {
      await sql`
        insert into app_settings (key, value, updated_at)
        values (${key}, ${value}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        on conflict (key) do update set value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      `;
    }
  }
}

export interface LlmConfig {
  provider: LlmProvider;
  /** The key on the active track only (main or locked backup). See lib/openrouter-key.ts. */
  openRouterApiKey: string | null;
  openRouterModel: string | null;
  openRouterKeySlot: KeySlot;
}

export function llmConfigFrom(s: Record<string, string>, env: Record<string, string | undefined>): LlmConfig {
  const rawProvider = (s[SETTING_KEYS.llmProvider] || env.LLM_PROVIDER || "anthropic").toLowerCase();
  const provider: LlmProvider = rawProvider === "openrouter" ? "openrouter" : "anthropic";
  const key = pickOpenRouterKey(s, env);
  return {
    provider,
    openRouterApiKey: key.apiKey,
    openRouterModel: s[SETTING_KEYS.openRouterModel] || env.OPENROUTER_MODEL || null,
    openRouterKeySlot: key.slot,
  };
}

// Effective LLM config: in-app settings override the matching env vars. Every
// OpenRouter caller takes its key from here, so the key-track switch moves
// them all at once.
export async function resolveLlmConfig(): Promise<LlmConfig> {
  const config = llmConfigFrom(await getSettings(), process.env);
  // The models members' episodes use are all on OpenRouter.
  return forMember() ? { ...config, provider: "openrouter" } : config;
}

export interface TtsConfig {
  provider: TtsProvider;
  openAiApiKey: string | null;
  openAiVoice: string;
  openAiModel: string;
  // The site's own Fish Audio key (Settings → Voice, or FISH_API_KEY env).
  // Per-user keys live under their own setting names — see resolveFishApiKey.
  fishApiKey: string | null;
  fishModel: string;
  // Bring-your-own-key mode for Fish: when on, the site key no longer covers
  // anyone and each user needs their own saved Fish key. A stored setting,
  // read on every call, so flipping it needs no deploy.
  fishByokRequired: boolean;
  // AssemblyAI TTS (Settings → Voice, or ASSEMBLYAI_API_KEY env).
  assemblyAiApiKey: string | null;
  assemblyAiVoice: string;
  assemblyAiModel: string;
  elevenLabsApiKey: string | null;
}

// Effective voice config. In-app settings override env vars, so an owner can
// paste one OpenAI key in Settings and every auto-narrated show gets audio.
export function ttsConfigFrom(s: Record<string, string>, env: Record<string, string | undefined>): TtsConfig {
  const raw = (s[SETTING_KEYS.ttsProvider] || env.TTS_PROVIDER || "openai").toLowerCase();
  const provider = (TTS_PROVIDERS as string[]).includes(raw) ? (raw as TtsProvider) : "openai";
  const rawFishModel = (s[SETTING_KEYS.fishModel] || env.FISH_TTS_MODEL || DEFAULT_FISH_MODEL).toLowerCase();
  const rawAssemblyModel = (s[SETTING_KEYS.assemblyAiModel] || env.ASSEMBLYAI_TTS_MODEL || DEFAULT_ASSEMBLYAI_MODEL).toLowerCase();
  return {
    provider,
    openAiApiKey: s[SETTING_KEYS.openAiTtsApiKey] || env.OPENAI_API_KEY || null,
    openAiVoice: s[SETTING_KEYS.openAiTtsVoice] || env.OPENAI_TTS_VOICE || DEFAULT_OPENAI_VOICE,
    openAiModel: s[SETTING_KEYS.openAiTtsModel] || env.OPENAI_TTS_MODEL || DEFAULT_OPENAI_TTS_MODEL,
    fishApiKey: s[SETTING_KEYS.fishApiKey] || env.FISH_API_KEY || null,
    fishModel: (FISH_MODELS as readonly string[]).includes(rawFishModel) ? rawFishModel : DEFAULT_FISH_MODEL,
    fishByokRequired: s[SETTING_KEYS.fishByokRequired] === "1",
    assemblyAiApiKey: s[SETTING_KEYS.assemblyAiApiKey] || env.ASSEMBLYAI_API_KEY || null,
    assemblyAiVoice: s[SETTING_KEYS.assemblyAiVoice] || env.ASSEMBLYAI_TTS_VOICE || DEFAULT_ASSEMBLYAI_VOICE,
    assemblyAiModel: (ASSEMBLYAI_MODELS as readonly string[]).includes(rawAssemblyModel) ? rawAssemblyModel : DEFAULT_ASSEMBLYAI_MODEL,
    elevenLabsApiKey: s[SETTING_KEYS.elevenLabsApiKey] || env.ELEVENLABS_API_KEY || null,
  };
}

export async function resolveTtsConfig(): Promise<TtsConfig> {
  return ttsConfigFrom(await getSettings(), process.env);
}

// --- Fish Audio keys ---------------------------------------------------------

// A user's own Fish key lives in app_settings under their user id, the same
// namespacing the preview counters use (preview_uses:<userId>:<date>).
export function fishUserKeySetting(userId: string): string {
  return `fish_api_key:${userId}`;
}

export interface FishKeyResolution {
  apiKey: string | null;
  byokRequired: boolean;
  // True when the returned key is the user's own saved key.
  ownKey: boolean;
}

// Which Fish key speaks for this user. A saved personal key always wins.
// With bring-your-own-key mode OFF, the site key (Settings → Voice, else the
// FISH_API_KEY env var) covers everyone else; with it ON, there is no site
// fallback and a user without their own key gets null.
export function fishKeyFrom(
  s: Record<string, string>,
  env: Record<string, string | undefined>,
  userId?: string | null,
): FishKeyResolution {
  const cfg = ttsConfigFrom(s, env);
  const own = userId ? s[fishUserKeySetting(userId)] || null : null;
  if (own) return { apiKey: own, byokRequired: cfg.fishByokRequired, ownKey: true };
  if (cfg.fishByokRequired) return { apiKey: null, byokRequired: true, ownKey: false };
  return { apiKey: cfg.fishApiKey, byokRequired: false, ownKey: false };
}

export async function resolveFishKey(userId?: string | null): Promise<FishKeyResolution> {
  return fishKeyFrom(await getSettings(), process.env, userId);
}

/** The voice OpenAI should use: the show's voice if it's an OpenAI voice, else the default. */
export function pickOpenAiVoice(showVoice: string | null | undefined, fallback: string): string | { id: string } {
  if (/^voice_/.test((showVoice || "").trim())) return { id: showVoice!.trim() };
  const v = (showVoice || "").trim().toLowerCase();
  return (OPENAI_VOICES as readonly string[]).includes(v) ? v : fallback;
}

// Mask a secret for display: keep a short prefix + last 4 chars.
export function maskSecret(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.length <= 8) return "••••";
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}
