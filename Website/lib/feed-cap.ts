// Feed episode cap (Jimmy, 2026-12-21): the daily news shows keep only the
// latest 5 episodes in their RSS feed, so Apple/Spotify/YouTube carry the
// current week instead of the whole back catalog. The website keeps every
// episode; older audio is archived off-feed. Undo: empty this set (or raise
// the limit) and redeploy — the full catalog returns to every platform.
const CAPPED_SHOW_IDS = new Set([
  "c311cb0e-cea5-47dc-af10-26dce371ed51", // 5:01 Diamond Hands
  "f3f0fc02-dac5-4310-b25a-163fa8b6b861", // District Daily Dose
  "77ca5686-7334-4202-bacd-028cd40be353", // 5W USA
  "1136dc44-f883-4254-bd4f-e4c866ef88a9", // 5W Global
  "593f6cac-8dd2-4891-96ee-609837dcac63", // Political Coffee Break
  "345925cc-0982-410c-9709-dac134f042c5", // 4 Season Parenting
]);

// Shared with episode cleanup: a capped feed lists this many episodes, and
// the hourly cleanup keeps at least this many published episodes with audio.
export const FEED_EPISODE_CAP = 5;
// SQLite treats a negative LIMIT as no limit.
const NO_LIMIT = -1;

export function feedEpisodeLimit(showId: string): number {
  return CAPPED_SHOW_IDS.has(showId) ? FEED_EPISODE_CAP : NO_LIMIT;
}
