// Pure helpers for the Now Playing screen (tested offline).

export const SPEEDS = [0.8, 1, 1.25, 1.5, 2] as const;

/** 75 -> "1:15", 3725 -> "1:02:05". Non-finite or negative -> "0:00". */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** The speed after `rate` in SPEEDS, wrapping around. Unknown rates go back to 1x. */
export function nextSpeed(rate: number): number {
  const i = SPEEDS.indexOf(rate as (typeof SPEEDS)[number]);
  if (i === -1) return 1;
  return SPEEDS[(i + 1) % SPEEDS.length];
}

/** Position for a tap at `x` on a bar `width` wide, clamped to the track. */
export function positionFromTap(x: number, width: number, duration: number): number {
  if (!(width > 0) || !(duration > 0)) return 0;
  return Math.min(duration, Math.max(0, (x / width) * duration));
}

export function progress(current: number, duration: number): number {
  if (!(duration > 0)) return 0;
  return Math.min(1, Math.max(0, current / duration));
}
