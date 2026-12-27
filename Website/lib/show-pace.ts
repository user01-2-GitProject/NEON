// How fast a show's voice really reads, from the show's own recordings. The
// voices differ too much for one number (lib/script-length.ts).
import { PLUG_SECONDS, WORDS_PER_MINUTE, wordCount } from "@/lib/script-length";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export interface Recording {
  script: string | null;
  duration_seconds: number | null;
}

/** Shorter recordings say more about the plugs than about the voice. */
const MIN_WORDS = 200;
/** Outside this the length and the script don't belong together. */
const SLOWEST = 100;
const FASTEST = 230;

/** The middle pace of these recordings, in words a minute, plugs left out. */
export function measuredPace(recordings: Recording[]): number {
  const paces = recordings
    .map(({ script, duration_seconds }) => {
      const words = wordCount(script || "");
      const speech = Number(duration_seconds ?? 0) - PLUG_SECONDS;
      return words >= MIN_WORDS && speech > 0 ? (words / speech) * 60 : 0;
    })
    .filter((pace) => pace >= SLOWEST && pace <= FASTEST)
    .sort((a, b) => a - b);
  if (!paces.length) return WORDS_PER_MINUTE;
  const mid = paces.length >> 1;
  return Math.round(paces.length % 2 ? paces[mid] : (paces[mid - 1] + paces[mid]) / 2);
}

/** Never throws: without a pace the usual one is good enough to write with. */
export async function showPace(db: SqlFn, showId: string): Promise<number> {
  try {
    // Lengths saved before Dec 18, 2026 were estimates from the word count.
    const rows = (await db`
      select script, duration_seconds from episodes
      where show_id = ${showId} and audio_url is not null and created_at > '2026-12-18'
      order by created_at desc limit 5
    `) as Recording[];
    return measuredPace(rows);
  } catch (err) {
    console.warn(`[pace] ${err instanceof Error ? err.message : String(err)}`);
    return WORDS_PER_MINUTE;
  }
}
