// How long an episode is: one place for the maths (jimmy, Dec 17).
//
// Before the recording exists, length comes from the script's word count at
// WORDS_PER_MINUTE (the writer is told both the minutes and the words it
// should aim for). Once there is audio, the real recording length is measured
// with ffprobe, plug-1 and plug-2 included (lib/recording-length.ts), and the
// word estimate is only the fallback when it can't be measured.

/** Average speaking pace of the voices. */
export const WORDS_PER_MINUTE = 125;
/** The writer is asked to land within this share of the target words. */
export const WORD_TOLERANCE = 0.1;

export function wordCount(script: string): number {
  return script.trim().split(/\s+/).filter(Boolean).length;
}

/** Words the script should have for this many minutes of speech. */
export function targetWords(minutes: number): { target: number; min: number; max: number } {
  const target = Math.round(Math.max(1, minutes) * WORDS_PER_MINUTE);
  return {
    target,
    min: Math.round(target * (1 - WORD_TOLERANCE)),
    max: Math.round(target * (1 + WORD_TOLERANCE)),
  };
}

/** Seconds of speech a script makes, estimated from its words. */
export function estimateSecondsFromWords(script: string): number {
  return Math.max(1, Math.round((wordCount(script) / WORDS_PER_MINUTE) * 60));
}
