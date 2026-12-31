// The station's clock. Nothing runs all day: a list of recorded reels goes round
// and round, and the time says which one is on and how far in it is. So everyone
// who tunes in lands on the same moment, like a radio.
//
//   reel    one long file with songs, DJ breaks, effects and shows already joined
//           up. One file, because a locked phone may not be allowed to start a
//           new one, and because nothing has to be lined up at every song.
//   cue     what is on at a place inside a reel, so players can name it.
//   cut-in  something live that takes over at its own time. When it ends, the
//           station is wherever the clock says, not where it was left.
//
// No imports, so the browser can use it too.

export type StationCue = { at: number; title: string; by: string | null; dj: string | null; kind: "song" | "talk" | "show" | "live" };
export type StationPiece = { src: string; seconds: number; cues: StationCue[] };
export type StationCutIn = StationPiece & { starts_at: number };
/** A piece at its place in time. It gives way at `until`, which may be before its end. */
export type StationSlot = StationPiece & { started_at: string; until: string };
export type StationList = {
  reels: StationPiece[];
  /** When the list began, in milliseconds. It goes round from there. */
  from?: number;
  /** Every cut-in that touches this stretch of time (milliseconds). */
  cutIns?: (from: number, to: number) => StationCutIn[];
};

const iso = (ms: number) => new Date(ms).toISOString();

/** What the station is playing at this moment, or null when it has nothing to play. */
export function slotAt(list: StationList, ms: number): StationSlot | null {
  const reels = list.reels.filter((reel) => reel.seconds > 0);
  const round = reels.reduce((sum, reel) => sum + reel.seconds * 1000, 0);
  const place = (piece: StationPiece, start: number, until: number): StationSlot => ({ src: piece.src, seconds: piece.seconds, cues: piece.cues, started_at: iso(start), until: iso(until) });
  const cutIns = (to: number) => (list.cutIns?.(ms, to) ?? []).filter((c) => c.seconds > 0).sort((a, b) => a.starts_at - b.starts_at);
  const live = cutIns(ms).filter((c) => c.starts_at <= ms && ms < c.starts_at + c.seconds * 1000).at(-1);
  if (live) return place(live, live.starts_at, live.starts_at + live.seconds * 1000);
  if (!round) return null;
  const from = Math.min(list.from ?? 0, ms);
  let start = ms - ((ms - from) % round);
  for (const reel of reels) {
    const end = start + reel.seconds * 1000;
    if (ms < end) return place(reel, start, Math.min(end, ...cutIns(end).map((c) => c.starts_at).filter((at) => at > ms)));
    start = end;
  }
  return null;
}

/** What is on at this many seconds into a piece. */
export function cueAt(slot: Pick<StationPiece, "cues">, seconds: number): StationCue | null {
  return slot.cues.filter((cue) => cue.at <= Math.max(0, seconds)).at(-1) ?? slot.cues[0] ?? null;
}

/** The next few things worth naming, with the moment each begins. DJ breaks aren't listed. */
export function comingUp(slot: StationSlot, next: StationSlot | null, ms: number, most = 3): { cue: StationCue; at: number }[] {
  const from = (s: StationSlot) => s.cues.map((cue) => ({ cue, at: Date.parse(s.started_at) + cue.at * 1000 })).filter(({ at }) => at < Date.parse(s.until));
  return [...from(slot), ...(next ? from(next) : [])].filter(({ cue, at }) => at > ms && cue.kind !== "talk").slice(0, most);
}

/** How a player that has slipped gets back in line: a jump when it is far out,
 * otherwise a speed so slightly off that nobody hears it. `off` is seconds ahead. */
export function correction(off: number): { jump: boolean; rate: number } {
  if (Math.abs(off) > 0.6) return { jump: true, rate: 1 };
  if (Math.abs(off) < 0.02) return { jump: false, rate: 1 };
  return { jump: false, rate: 1 - Math.sign(off) * Math.min(0.03, Math.max(0.01, Math.round(Math.abs(off) * 20) / 100)) };
}
