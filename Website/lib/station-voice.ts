// Gives an approved break its voice on the test copy. A break is only ever read
// aloud after a person's thumbs up, and only once: the recording is kept.
//
// Cloudflare's own copy of a Deepgram voice, held under a daily number of letters
// so it stays inside what the account gets for free (shared with
// lib/voice-donation-listen.ts). When it can't be read, the break stays silent
// and the desk says so; a second thumbs up tries again.
import { sql as siteSql } from "@/lib/db";
import { mp3Seconds, stripMp3Metadata } from "@/lib/mp3";
import type { DjBody, LineBody } from "@/lib/station-hand-in";
import { getStorage } from "@/lib/storage";

type Db = typeof siteSql;
type Ai = { run(model: string, input: Record<string, string>, opts: { returnRawResponse: true }): Promise<Response> };

const MODEL = "@cf/deepgram/aura-1";
/** About 4,100 of the 10,000 free units a day: some 9 to 15 breaks. */
const LETTERS_A_DAY = 3000;

/** The voices a DJ can have, and how to tell them apart. */
export const STATION_VOICES: Record<string, string> = {
  asteria: "American woman", luna: "American woman, younger", stella: "American woman, bright", athena: "British woman", hera: "American woman, lower",
  orion: "American man", arcas: "American man, easygoing", perseus: "American man, firm", angus: "Irish man", orpheus: "American man, warm", helios: "British man", zeus: "American man, deep",
};
const NAMES = Object.keys(STATION_VOICES);

/** The voice named in the DJ's own words. Without one, always the same one for that name. */
export function voiceFor(dj: string, wanted: string): string {
  const named = wanted.toLowerCase().split(/[^a-z]+/).find((w) => NAMES.includes(w));
  return named ?? NAMES[[...dj.toLowerCase()].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % NAMES.length];
}

export const breakKey = (id: string) => `station-${id}`;

async function cloudflareAi(): Promise<Ai | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    return ((await getCloudflareContext({ async: true })).env as unknown as { AI?: Ai }).AI ?? null;
  } catch {
    return null;
  }
}

/** Reads one approved break aloud and keeps it. False when it has no voice yet. */
export async function voiceBreak(db: Db, id: string, ai?: Ai | null): Promise<boolean> {
  const [row] = (await db`select name, body from station_items where id = ${id} and kind = 'line' and state = 'approved'`) as { name: string; body: string }[];
  if (!row) return false;
  const line = JSON.parse(row.body) as LineBody;
  if (line.seconds) return true;
  const mouth = ai === undefined ? await cloudflareAi() : ai;
  if (!mouth) return false;
  try {
    const [dj] = (await db`select body from station_items where kind = 'dj' and state in ('approved', 'waiting') and lower(name) = ${row.name.toLowerCase()} order by state limit 1`) as { body: string }[];
    const today = `station_letters:${new Date().toISOString().slice(0, 10)}`;
    const letters = line.text.length;
    const [room] = (await db`
      insert into app_settings (key, value, updated_at) values (${today}, ${String(letters)}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      on conflict (key) do update set value = cast(value as integer) + ${letters}, updated_at = excluded.updated_at
      where cast(value as integer) + ${letters} <= ${LETTERS_A_DAY} returning value
    `) as { value: string }[];
    if (!room) return false;
    const said = await mouth.run(MODEL, { text: line.text, speaker: voiceFor(row.name, dj ? (JSON.parse(dj.body) as DjBody).voice : ""), encoding: "mp3" }, { returnRawResponse: true });
    if (!said.ok) throw new Error(`voice answered ${said.status}`);
    const audio = Buffer.from(stripMp3Metadata(await said.arrayBuffer()));
    const seconds = Math.round(mp3Seconds(audio) * 1000) / 1000;
    if (seconds < 1) throw new Error("no sound in the answer");
    await getStorage().putLiveTurn(breakKey(id), audio, "audio/mpeg");
    await db`update station_items set body = json_set(body, '$.seconds', ${seconds}) where id = ${id}`;
    return true;
  } catch (err) {
    console.warn(`[station] a break couldn't be read aloud: ${err instanceof Error ? err.message : "error"}`);
    return false;
  }
}
