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
