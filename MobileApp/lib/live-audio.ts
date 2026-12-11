// Which Live Show turns can be heard, and in what order. Pure, so it's tested
// offline; lib/useLiveListen.ts does the actual playback.
import type { LiveTurn } from "./api";

// Authenticated playback only uses the route the NEON backend generates.
// Keep this as a relative path check so native players never receive a bearer
// alongside an arbitrary URL supplied by the live transcript.
export function isLiveAudioPath(path: string): boolean {
  return /^\/api\/live\/turns\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/audio$/i.test(path);
}

export const isAudible = (turn: LiveTurn): boolean =>
  turn.kind === "speech" && turn.audio_status === "ready" && Boolean(turn.audio_url);

/** The first audible turn after `lastPlayedSeq`, or null when caught up. */
export function nextAudible(turns: LiveTurn[], lastPlayedSeq: number): LiveTurn | null {
  let best: LiveTurn | null = null;
  for (const turn of turns) {
    if (turn.seq > lastPlayedSeq && isAudible(turn) && (!best || turn.seq < best.seq)) best = turn;
  }
  return best;
}

/** Wait this long with nothing to play before filling with a bumper. */
export const FILL_DELAY_MS = 3000;
/** After this many bumpers back to back, wait quietly: the hosts are really away. */
export const MAX_FILLERS_IN_A_ROW = 4;

/**
 * Should the player fill dead air with a bumper ("commercial")? Mirrors
 * Website/lib/live-fill.ts; the app has no mode from the server, so it leans
 * on the short delay and the cap instead.
 */
export function shouldFill(bumperCount: number, fillersInARow: number): boolean {
  return bumperCount > 0 && fillersInARow < MAX_FILLERS_IN_A_ROW;
}

/** Bumpers in rotation: the next one after `index`, wrapping. */
export function pickBumper<T>(bumpers: T[], index: number): T | null {
  return bumpers.length ? bumpers[index % bumpers.length] : null;
}

/** A random id for the channel heartbeat (the server wants 8–64 of A-Z a-z 0-9 _ -). */
export function newViewerId(random: () => number = Math.random): string {
  let id = "app";
  while (id.length < 24) id += Math.floor(random() * 36).toString(36);
  return id;
}

/**
 * Where to start when the listener taps Listen: just before the latest audible
 * turn, so they hear the line that is "on air" now rather than the whole backlog.
 */
export function listenStartSeq(turns: LiveTurn[]): number {
  let latest = 0;
  for (const turn of turns) if (isAudible(turn) && turn.seq > latest) latest = turn.seq;
  return latest > 0 ? latest - 1 : 0;
}

/** Scroll metrics as a ScrollView reports them in onScroll. */
export type ScrollMetrics = {
  contentOffset: { y: number };
  contentSize: { height: number };
  layoutMeasurement: { height: number };
};

/**
 * True when the reader is within `slack` px of the bottom. The live room only
 * follows new transcript lines then, so scrolling up (to Listen live, the
 * join box) isn't yanked back down every time someone speaks.
 */
export function isNearBottom(m: ScrollMetrics, slack = 120): boolean {
  return m.contentOffset.y + m.layoutMeasurement.height >= m.contentSize.height - slack;
}
