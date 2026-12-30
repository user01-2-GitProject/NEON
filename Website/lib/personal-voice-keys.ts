import { sql } from "./db";
import { SETTING_KEYS_OF_MEMBERS, setSettings } from "./settings";
import { available, open, seal } from "./provider-secrets";

export const providers = ["openai", "assemblyai", "elevenlabs", "fish"] as const;
type Provider = (typeof providers)[number];
export function isProvider(name: unknown): name is Provider {
  return providers.some((p) => p === name);
}

// Members' own keys. They live sealed in member_voice_keys, are opened only
// while one of that member's own shows is being read, and never go to a page,
// a log or an AI that writes. Before db/d1/0027 they were rows in app_settings:
// those still work, and go when the member saves or removes that key.
const sealedAs = (userId: string, provider: Provider) => `member-voice-key:${provider}:${userId}`;
const oldName = (userId: string, provider: Provider) => SETTING_KEYS_OF_MEMBERS[provider] + userId;

export async function personalVoiceKey(userId: string, provider: string) {
  if (!isProvider(provider)) return null;
  const [row] = await sql`select sealed from member_voice_keys where user_id = ${userId} and provider = ${provider}`;
  if (row) return open(sealedAs(userId, provider), String(row.sealed));
  const name = oldName(userId, provider);
  const [old] = await sql`select value from app_settings where key=${name}`;
  if (!old?.value) return null;
  const value = String(old.value);
  // Older Fish settings predate encrypted provider storage.
  if (provider === "fish" && !value.startsWith("enc:")) return value;
  return open(name, value.slice(4));
}

/** Which services this person has a key for. Never the keys. */
export async function voiceKeyStatus(userId: string) {
  const names = providers.map((p) => oldName(userId, p));
  const rows = (await sql`
    select provider as name from member_voice_keys where user_id = ${userId}
    union all
    select key from app_settings where key in (${names[0]},${names[1]},${names[2]},${names[3]}) and length(value)>0
  `) as { name: string }[];
  const has = new Set(rows.map((r) => r.name));
  return { canSave: available(), saved: Object.fromEntries(providers.map((p, i) => [p, has.has(p) || has.has(names[i])])) };
}

export async function saveVoiceKey(userId: string, provider: Provider, value: string | null) {
  if (value === null) {
    await sql`delete from member_voice_keys where user_id = ${userId} and provider = ${provider}`;
  } else {
    const sealed = await seal(sealedAs(userId, provider), value);
    await sql`
      insert into member_voice_keys (user_id, provider, sealed) values (${userId}, ${provider}, ${sealed})
      on conflict (user_id, provider) do update set sealed = excluded.sealed, created_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    `;
  }
  await setSettings({ [oldName(userId, provider)]: null });
}

/** Asks the service whether it knows a key, with a request that costs nothing.
 * "unsure": it couldn't be asked just now. */
export async function checkVoiceKey(provider: Provider, key: string): Promise<"good" | "bad" | "unsure"> {
  const [url, headers] = ({
    fish: ["https://api.fish.audio/apikey/self", { Authorization: `Bearer ${key}` }],
    assemblyai: ["https://api.assemblyai.com/v2/transcript?limit=1", { Authorization: key }],
    elevenlabs: ["https://api.elevenlabs.io/v1/user", { "xi-api-key": key }],
    openai: ["https://api.openai.com/v1/models", { Authorization: `Bearer ${key}` }],
  } satisfies Record<Provider, [string, Record<string, string>]>)[provider];
  try {
    const res = await fetch(url, { headers, redirect: "manual", signal: AbortSignal.timeout(10_000) });
    // A key that is only allowed to speak is refused here, but it is a real one.
    // (A firewall's own 403 is a web page.)
    if (res.ok || (res.status === 403 && res.headers.get("content-type")?.includes("json"))) return "good";
    if (res.status !== 401) return "unsure";
    return (await res.text().catch(() => "")).includes("missing_permissions") ? "good" : "bad";
  } catch {
    return "unsure";
  }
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
