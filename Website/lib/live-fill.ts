// When a NEON Live player should play a bumper ("commercial") instead of dead
// air. No imports, so the browser player can use it; the app keeps a copy in
// MobileApp/lib/live-audio.ts.

/** Fill a gap with a bumper when the next host line is at least this far off. */
export const FILL_GAP_SECONDS = 4;
/** After this many bumpers back to back, wait quietly: the hosts are really away. */
export const MAX_FILLERS_IN_A_ROW = 4;

/**
 * Should a free player play a bumper now? Only while the hosts are on (live or
 * warming up), when the next line is still being voiced or is a few seconds
 * off, and not forever: replay mode takes over once the hosts are away.
 */
export function shouldFill(opts: {
  mode: "warming" | "live" | "episodes" | "off";
  nextAirIn: number | null;
  nextLineWaiting: boolean;
  fillersInARow: number;
  hasBumpers: boolean;
}): boolean {
  if (!opts.hasBumpers || opts.fillersInARow >= MAX_FILLERS_IN_A_ROW) return false;
  if (opts.mode !== "live" && opts.mode !== "warming") return false;
  if (opts.nextLineWaiting) return true;
  return opts.nextAirIn === null || opts.nextAirIn >= FILL_GAP_SECONDS;
}
