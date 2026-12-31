// The owner's own words for a voice ("raspy", "good villain"). They replace the
// built-in ones (lib/voices.ts) wherever a voice is picked.
import type { sql as SiteSql } from "@/lib/db";
import { VOICE_CATALOG } from "@/lib/voices";

const SETTING = "voice_words";
const MAX_WORDS = 6;

export type VoiceWords = Record<string, string[]>;

/** "Raspy, slow , raspy" as a list, or null when it isn't one. */
export function wordsFrom(text: unknown): string[] | null {
  if (typeof text !== "string") return null;
  const words = [...new Set(text.split(/[,|]/).map((w) => w.trim().replace(/\s+/g, " ")).filter(Boolean))];
  return words.length <= MAX_WORDS && words.every((w) => /^[\p{L}\p{N}' -]{1,24}$/u.test(w)) ? words : null;
}

export async function voiceWords(db: typeof SiteSql): Promise<VoiceWords> {
  const [row] = (await db`select value from app_settings where key = ${SETTING}`) as { value: string }[];
  try {
    return row ? (JSON.parse(row.value) as VoiceWords) : {};
  } catch {
    return {};
  }
}

/** No words: back to the built-in ones. False for a voice that isn't in the catalog. */
export async function saveVoiceWords(db: typeof SiteSql, id: string, words: string[]): Promise<boolean> {
  if (!VOICE_CATALOG.some((v) => v.id === id)) return false;
  // One statement, so two changes at once are both kept.
  const path = `$."${id}"`;
  const list = JSON.stringify(words);
  await db`
    insert into app_settings (key, value, updated_at)
    values (${SETTING}, case when ${words.length} then json_object(${id}, json(${list})) else '{}' end, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set updated_at = excluded.updated_at,
      value = case when ${words.length} then json_set(value, ${path}, json(${list})) else json_remove(value, ${path}) end
  `;
  return true;
}
