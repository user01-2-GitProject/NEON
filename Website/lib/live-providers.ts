import { sql } from "@/lib/db";
import { resolveLlmConfig, resolveTtsConfig } from "@/lib/settings";
import { available, seal as encrypt, open } from "./provider-secrets";

export const services = ["tts", "ssp", "agent"] as const;
type Service = (typeof services)[number];
const prefix = "live_provider_";
export { available };
export const seal = (service: Service, secret: string) => encrypt(prefix + service, secret);
type Rows = Record<string, string>;

async function rows(): Promise<Rows> {
  const result = await sql`select key,value from app_settings where key in
  ('live_provider_agent','live_provider_ssp','live_provider_tts','live_provider_voice')`;
  return Object.fromEntries(result.map((r) => [r.key, r.value]));
}
const fallback = (s: Service) =>
  ({
    agent: process.env.LIVE_OPENROUTER_API_KEY,
    tts: process.env.LIVE_OPENAI_API_KEY,
    ssp: process.env.LIVE_SSP_API_KEY,
  })[s];
async function resolve(service: Service, settings: Rows) {
  const value = settings[prefix + service];
  return value ? open(prefix + service, value) : fallback(service);
}
export async function liveAgentKey() {
  return resolve("agent", await rows());
}
export async function liveVoice(speaker: string) {
  const voices: Record<string, string> = { Rex: "onyx", Nova: "nova", NEON: "alloy" };
  if (!Object.hasOwn(voices, speaker)) return null;
  const s = await rows();
  if (s[prefix + "voice"] === "assemblyai") {
    const ids: Record<string, string> = { Rex: "aai-gregorio", Nova: "aai-kyla", NEON: "aai-wallace" };
    return { voice: "assemblyai:" + ids[speaker] };
  }
  if (s[prefix + "voice"] !== "openai") return null;
  const apiKey = await resolve("tts", s);
  if (!apiKey) throw Error("LIVE voice key unavailable");
  return { apiKey, voice: voices[speaker] };
}
export async function status() {
  const s = await rows();
  // The network key on whichever track the switch is on.
  const network = await resolveLlmConfig();
  const onBackup = network.openRouterKeySlot === "backup";
  const ownerSwapped = onBackup && !network.openRouterMovedItself;
  const sources: Rows = {};
  const missing: Service[] = [];
  for (const id of services) {
    // An owner swapped to the backup track: LIVE's own key steps aside too, so one
    // switch moves every OpenRouter call (lib/live-channel-runtime.ts).
    if (id === "agent" && ownerSwapped) {
      if (network.openRouterApiKey) sources[id] = "Backup OpenRouter key";
      else {
        missing.push(id);
        sources[id] = "No backup key";
      }
      continue;
    }
    if (s[prefix + id]) {
      try {
        await resolve(id, s);
        sources[id] = "Saved for LIVE";
      } catch {
        missing.push(id);
        sources[id] = "Locked. Check the server secret.";
      }
    } else if (fallback(id)) sources[id] = "LIVE environment";
    else if (id === "agent" && network.openRouterApiKey)
      sources[id] = onBackup ? "Backup OpenRouter key" : "Network OpenRouter key";
    else {
      missing.push(id);
      sources[id] = "No key";
    }
  }
  const selected = s[prefix + "voice"];
  const voice = selected === "assemblyai" || selected === "openai" ? selected : "edge";
  const hasAssembly = Boolean((await resolveTtsConfig()).assemblyAiApiKey);
  sources.assemblyai = hasAssembly ? "Network AssemblyAI key" : "No key";
  const requiredKeys = missing.filter(id => id === "agent" || (id === "tts" && voice === "openai"));
  return { sources, canSave: available(), voice, requiredKeys: voice === "assemblyai" && !hasAssembly ? [...requiredKeys, "assemblyai"] : requiredKeys };
}
export async function writeLiveSettings(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return 400;
  const data = input as Record<string, unknown>;
  const updates: Record<string, string | null> = {};
  for (const id of services) {
    const value = data[id];
    if (data["clear_" + id] === true) updates[prefix + id] = null;
    else if (value !== undefined && value !== "") {
      if (typeof value !== "string" || !/^[!-~]{8,4096}$/.test(value)) return 400;
      if (!available()) return 503;
      updates[prefix + id] = await seal(id, value);
    }
  }
  if (data.voice !== undefined) {
    if (data.voice !== "assemblyai" && data.voice !== "openai" && data.voice !== "edge") return 400;
    updates[prefix + "voice"] = data.voice;
  }
  const s = { ...(await rows()) };
  for (const [k, v] of Object.entries(updates)) s[k] = v ?? "";
  if (s[prefix + "voice"] === "openai" && !(await resolve("tts", s))) return 422;
  if (s[prefix + "voice"] === "assemblyai" && !(await resolveTtsConfig()).assemblyAiApiKey) return 422;
  if (!Object.keys(updates).length) return 400;
  await sql.transaction((tx) =>
    Object.entries(updates).map(([name, value]) =>
      value === null
        ? tx`delete from app_settings where key=${name}`
        : tx`insert into app_settings(key,value,updated_at) values(${name},${value},strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      on conflict(key) do update set value=excluded.value, updated_at=excluded.updated_at`,
    ),
  );
  return 200;
}
