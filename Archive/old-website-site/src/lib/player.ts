/* Pure helpers for the in-site player (src/Player.tsx), kept free of
   React and the DOM so node --test can pin them. */

import { formatDuration } from './format.ts'

export type Track = {
  /* Allowlisted network media URL (isNetworkMediaUrl): never a
     third-party load. */
  src: string
  title: string
  /* Show slug, for telemetry and the "now playing" link. */
  show: string
  showName: string
  art: string | null
}

export const RATES = [1, 1.25, 1.5, 2] as const
export const SKIP_BACK_SECS = 15
export const SKIP_FORWARD_SECS = 30

/* Cycles 1× → 1.25× → 1.5× → 2× → 1×. An unknown rate starts over at 1×. */
export function nextRate(rate: number): number {
  const i = RATES.indexOf(rate as (typeof RATES)[number])
  return RATES[(i + 1) % RATES.length]
}

/* 0:07, 4:05, 1:02:09. Unknown or negative time reads 0:00. The
   rendering lives in formatDuration (lib/format.ts) — the player only
   clamps its input to a whole, non-negative second — so the episode
   clock and the episode-list duration can never drift apart. */
export function formatClock(secs: number): string {
  const total = Number.isFinite(secs) && secs > 0 ? Math.floor(secs) : 0
  return formatDuration(total) ?? '0:00'
}

/* A seek target inside the episode. With an unknown duration (metadata
   not loaded yet) only the floor at 0 applies. */
export function clampTime(target: number, duration: number): number {
  const floor = Math.max(0, target)
  return Number.isFinite(duration) && duration > 0 ? Math.min(floor, duration) : floor
}

/* What survives a page change. Each page is its own document, so the
   audio stops when a visitor clicks to another page; the player saves
   the episode and position in sessionStorage and the next page offers
   it back, paused, at the same spot (browsers block autoplay, so it
   never resumes on its own). */
export type SavedPlayback = { track: Track; time: number; rate: number }

export const SAVED_KEY = 'neon_player'

export function parseSaved(raw: string | null, isAllowed: (url: string) => boolean): SavedPlayback | null {
  if (!raw) return null
  let v: unknown
  try {
    v = JSON.parse(raw)
  } catch {
    return null
  }
  if (!v || typeof v !== 'object') return null
  const { track, time, rate } = v as Record<string, unknown>
  if (!track || typeof track !== 'object') return null
  const t = track as Record<string, unknown>
  if (typeof t.src !== 'string' || !isAllowed(t.src)) return null
  if (typeof t.title !== 'string' || typeof t.show !== 'string' || typeof t.showName !== 'string') return null
  const art = typeof t.art === 'string' && isAllowed(t.art) ? t.art : null
  return {
    track: { src: t.src, title: t.title, show: t.show, showName: t.showName, art },
    time: typeof time === 'number' && Number.isFinite(time) && time > 0 ? time : 0,
    rate: RATES.includes(rate as (typeof RATES)[number]) ? (rate as number) : 1,
  }
}
