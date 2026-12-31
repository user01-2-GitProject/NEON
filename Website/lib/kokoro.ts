// Kokoro's voices: an open speech model (Apache 2.0) that a service runs for
// NEON, or a server of our own when LOCAL_TTS_URL is set. Free for whoever makes
// the show, but NEON pays for every letter, so there is a daily limit
// (kokoroLettersPerDay in lib/membership-plans.ts). Off until kokoroOpen is on.
//
// This is the one paid thing a standard episode may use. It goes through here
// only, never through the free-AI sender in lib/resources.ts.
import { sql } from "@/lib/db";
import { getMembershipConfig } from "@/lib/membership";
import { fetchWithTimeout } from "@/lib/request-timeout";
import { resolveLlmConfig } from "@/lib/settings";
import { openRouterSend } from "@/lib/openrouter-backup";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const KOKORO_URL = "https://openrouter.ai/api/v1/audio/speech";
export const KOKORO_MODEL = "hexgrad/kokoro-82m";
/** One request's worth of text. The model reads about 4,000 tokens at most. */
export const KOKORO_MAX_CHARS = 2000;
const LETTERS = "kokoro_letters:";

/** Kokoro can't be used now, and trying again won't change that. The message is
 * for the person listening to a sample. */
export class KokoroClosedError extends Error {}

const ownServer = () => Boolean(process.env.LOCAL_TTS_URL);

/** Can Kokoro's voices be picked right now? */
export async function kokoroOpen(): Promise<boolean> {
  if (ownServer()) return true;
  const { kokoroOpen: open } = await getMembershipConfig();
  return open && Boolean((await resolveLlmConfig()).openRouterApiKey);
}

/** Counts letters against today's limit (UTC) before they are read. False when
 * they don't fit: then nothing was counted. */
export async function takeKokoroLetters(db: SqlFn, letters: number): Promise<boolean> {
  if (ownServer()) return true;
  const { kokoroLettersPerDay: limit } = await getMembershipConfig();
  if (letters > limit) return false;
  const key = LETTERS + new Date().toISOString().slice(0, 10);
  const counted = (await db`
    insert into app_settings (key, value, updated_at)
    values (${key}, ${String(letters)}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = cast(cast(app_settings.value as integer) + ${letters} as text),
      updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where cast(app_settings.value as integer) + ${letters} <= ${limit}
    returning key
  `) as unknown[];
  // Only today's count matters.
  if (counted.length) await db`delete from app_settings where key glob 'kokoro_letters:*' and key < ${key}`;
  return counted.length > 0;
}

/** Reads one piece aloud. `counted`: its letters are already in today's count. */
export async function kokoroSpeech(text: string, voice: string, counted = false): Promise<Buffer> {
  if (!(await kokoroOpen())) throw new KokoroClosedError("Kokoro's voices aren't open right now. Pick another voice.");
  if (!counted && !(await takeKokoroLetters(sql, text.length))) {
    throw new KokoroClosedError("Kokoro's voices have reached today's limit. Try again tomorrow, or pick another voice.");
  }
  const { openRouterApiKey } = await resolveLlmConfig();
  let res: Response;
  try {
    res = await openRouterSend((u, i) => fetchWithTimeout(u, i, "Kokoro"))(KOKORO_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${openRouterApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: KOKORO_MODEL, voice, input: text, response_format: "mp3", provider: { only: ["deepinfra"] } }),
    });
  } catch (err) {
    throw new Error(`Free voice failed (Kokoro): ${err instanceof Error ? err.message : String(err)}`);
  }
  if (!res.ok) throw new Error(`Free voice failed (Kokoro): it answered ${res.status}`);
  // A refusal can come back as words with a good status.
  if (!/^audio\//.test(res.headers.get("content-type") ?? "")) throw new Error("Free voice failed (Kokoro): no audio came back");
  const audio = Buffer.from(await res.arrayBuffer());
  if (!audio.length) throw new Error("Free voice failed (Kokoro): no audio came back");
  return audio;
}
