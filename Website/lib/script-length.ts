// How long an episode is: one place for the maths (jimmy, Dec 17).
//
// A show's length is the whole recording, plug-1 and plug-2 included, so the
// script fills what the plugs leave. The writer is told the minutes and the
// words that fill them at the pace this show's own voice really reads: the
// voices run from about 120 to 210 words a minute, so one fixed number made
// every show short (Dec 27: 125 was asked, 165 is the middle of what 45
// recordings measured). lib/show-pace.ts reads the pace from the show's latest
// recordings; WORDS_PER_MINUTE is for a show that has none yet.
//
// Once there is audio, the real recording length is measured with ffprobe
// (lib/recording-length.ts), and the word estimate is only the fallback when it
// can't be measured.

/** Speaking pace of a show that hasn't been recorded yet. */
export const WORDS_PER_MINUTE = 165;
/** What plug-1 and plug-2 add to every episode, measured Dec 27. */
export const PLUG_SECONDS = 50;
/** The writer is asked to land within this share of the target words. */
export const WORD_TOLERANCE = 0.1;

export function wordCount(script: string): number {
  return script.trim().split(/\s+/).filter(Boolean).length;
}

/** Words that take this many minutes to say. */
export function targetWords(minutes: number, pace = WORDS_PER_MINUTE): { target: number; min: number; max: number } {
  return range(Math.round(minutes * pace));
}

function range(target: number) {
  return {
    target,
    min: Math.round(target * (1 - WORD_TOLERANCE)),
    max: Math.round(target * (1 + WORD_TOLERANCE)),
  };
}

/** Minutes of speech in an episode of this length, without the plugs. */
export function speechMinutes(episodeMinutes: number): number {
  const minutes = Math.max(1, episodeMinutes);
  return Math.max(minutes / 2, minutes - PLUG_SECONDS / 60);
}

/** Words the script of an episode of this length should have. */
export function episodeWords(episodeMinutes: number, pace = WORDS_PER_MINUTE): { target: number; min: number; max: number } {
  return targetWords(speechMinutes(episodeMinutes), pace);
}

/** One of `count` equal parts of those words. */
export function partWords(episodeMinutes: number, count: number, pace = WORDS_PER_MINUTE): { target: number; min: number; max: number } {
  return range(Math.round(episodeWords(episodeMinutes, pace).target / count));
}

/** Seconds of speech a script makes, estimated from its words. */
export function estimateSecondsFromWords(script: string, pace = WORDS_PER_MINUTE): number {
  return Math.max(1, Math.round((wordCount(script) / pace) * 60));
}
