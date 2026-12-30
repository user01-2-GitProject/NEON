// What NEON Live is playing this second, for the station's player on other
// websites (/embed/live). The player is finished; the songs are not here yet.
//
// FOR THE STATION: make stationNow() answer from the song list and the clock,
// and every player starts working. Nothing else needs to change.
//   src         an address anyone can play without signing in
//   started_at  when this song began, so everybody hears the same moment
// The player joins the song at that moment and asks again when it ends.
export type StationSong = { title: string; by: string | null; src: string; seconds: number; started_at: string };
export type StationNow = { on: true; at: string; now: StationSong } | { on: false; at: string };

export async function stationNow(at: Date = new Date()): Promise<StationNow> {
  return { on: false, at: at.toISOString() };
}
