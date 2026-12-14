import { sql } from "./db";
import { fishUserKeySetting, setSettings } from "./settings";
import { available, open, seal } from "./provider-secrets";

export const providers = ["openai", "assemblyai", "elevenlabs", "fish"] as const;
type Provider = (typeof providers)[number];
export function isProvider(name: unknown): name is Provider {
  return providers.some((p) => p === name);
}
function setting(userId: string, provider: Provider) {
  return provider === "fish" ? fishUserKeySetting(userId) : `voice_${provider}:${userId}`;
}

export async function personalVoiceKey(userId: string, provider: string) {
  if (!isProvider(provider)) return null;
  const name = setting(userId, provider);
  const [row] = await sql`select value from app_settings where key=${name}`;
  if (!row?.value) return null;
  const value = String(row.value);
  // Older Fish settings predate encrypted provider storage.
  if (provider === "fish" && !value.startsWith("enc:")) return value;
  return open(name, value.slice(4));
}

export async function voiceKeyStatus(userId: string) {
  const names = providers.map((p) => setting(userId, p));
  const rows = await sql`select key from app_settings where key in
    (${names[0]},${names[1]},${names[2]},${names[3]}) and length(value)>0`;
  const saved = Object.fromEntries(providers.map((p, i) => [p, rows.some((r) => r.key === names[i])]));
  return { canSave: available(), saved };
}

export async function saveVoiceKey(userId: string, provider: Provider, value: string | null) {
  const name = setting(userId, provider);
  await setSettings({ [name]: value === null ? null : "enc:" + (await seal(name, value)) });
}

export type MyVoice = { id: string; label: string };
type Parsed = { provider: Provider; key: string | null; voice: string } | { error: string };

function literal(code: string, names: string): string | null {
  const m = code.match(new RegExp(`["']?\\b(?:${names})["']?\\s*[:=]\\s*(["'\`])([^"'\`\\n]+)\\1`));
  return m ? m[2].trim() : null;
}

/** Reads a provider's sample code as text (never runs it): which provider, the API key, the voice. */
export function parseVoiceCode(code: string): Parsed {
  const provider: Provider | null = /elevenlabs/i.test(code)
    ? "elevenlabs"
    : /assemblyai/i.test(code)
      ? "assemblyai"
      : /fish[\s._-]?audio/i.test(code)
        ? "fish"
        : /openai/i.test(code)
          ? "openai"
          : null;
  if (!provider) return { error: "Couldn't tell which provider this code is for. NEON reads OpenAI, AssemblyAI, ElevenLabs and Fish Audio code." };
  const base = literal(code, "ttsBaseUrl|baseURL|baseUrl|base_url");
  if (provider === "assemblyai" && base && !/^https:\/\/tts\.us\.assemblyai\.com\/?$/.test(base)) {
    return { error: "NEON speaks to AssemblyAI's US zone only, so voices from other zones won't play." };
  }
  const key =
    literal(code, "apiKey|api_key|xi-api-key|token") ??
    code.match(/Bearer\s+([!-~]{8,})["'`]/)?.[1] ??
    null;
  const voice =
    provider === "openai"
      ? (code.match(/\bvoice["']?\s*:\s*\{\s*["']?id["']?\s*:\s*(["'`])([^"'`\n]+)\1/)?.[2] ?? literal(code, "voice"))
      : provider === "elevenlabs"
        ? (literal(code, "voice_id|voiceId") ?? code.match(/\.(?:convert|stream)\(\s*(["'`])([^"'`\n]+)\1/)?.[2] ?? null)
        : provider === "fish"
          ? literal(code, "reference_id|referenceId")
          : literal(code, "voice_id|voiceId");
  if (!voice) return { error: "Found no voice in that code. Paste the sample that names the voice you want." };
  if (key && !/^[!-~]{8,4096}$/.test(key)) return { error: "That API key doesn't look right." };
  return { provider, key, voice: voice.trim() };
}

const myVoicesKey = (userId: string) => `my_voices:${userId}`;

export async function myVoices(userId: string): Promise<MyVoice[]> {
  const [row] = await sql`select value from app_settings where key=${myVoicesKey(userId)}`;
  try {
    const list = JSON.parse(String(row?.value ?? "[]"));
    return Array.isArray(list) ? list.filter((v) => typeof v?.id === "string" && typeof v?.label === "string") : [];
  } catch {
    return [];
  }
}

export async function saveMyVoices(userId: string, voices: MyVoice[]) {
  await setSettings({ [myVoicesKey(userId)]: voices.length ? JSON.stringify(voices) : null });
}
