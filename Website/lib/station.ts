// What NEON Live is playing this second, for every player that shows the
// station: the ones on other websites (/embed/live) and NEON's own
// (lib/player-store.ts). The players are finished; the songs are not here yet.
//
// FOR THE STATION: make stationNow() answer from the song list and the clock,
// and every player starts working. Nothing else needs to change.
//   dj          who is on the air, as it should be read: "Ruby Reed"
//   src         an address anyone can play without signing in
//   started_at  when this song began, so everybody hears the same moment
//   seconds     how long it is. Must be true: the ON AIR sign goes out when a
//               song has run its length and nothing has taken its place.
// The player joins the song at that moment and asks again when it ends.
// Answer { on: false } whenever nothing is really playing: the sign follows it.
export type StationSong = { title: string; src: string; seconds: number; started_at: string };
export type StationNow = { on: true; at: string; dj: string | null; now: StationSong } | { on: false; at: string };

export async function stationNow(at: Date = new Date()): Promise<StationNow> {
  return { on: false, at: at.toISOString() };
}
