// NEON Live, the music station: what's playing this second. The website answers
// (Website/lib/station.ts), and every player joins the same song at the same moment.
import { API_URL } from "./config";

export type StationNow =
  | { on: true; at: string; dj: string | null; now: { title: string; src: string; seconds: number; started_at: string } }
  | { on: false; at: string };

/** How far into its song the station is, or null when nothing is really playing:
 * it's off, or the last song has run its length and nothing followed. */
export function songPlace(station: StationNow): number | null {
  if (!station.on) return null;
  const place = (Date.parse(station.at) - Date.parse(station.now.started_at)) / 1000;
  return Number.isFinite(place) && place >= 0 && place < station.now.seconds ? place : null;
}

export async function fetchStation(): Promise<StationNow> {
  const res = await fetch(`${API_URL}/embed/live/now`);
  if (!res.ok) throw new Error("The station didn't answer.");
  return (await res.json()) as StationNow;
}
