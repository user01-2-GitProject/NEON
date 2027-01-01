// NEON Live, the music station: what is playing this second.
//
// Every player asks this one place: the website's own player
// (lib/player-store.ts), the ones on other people's pages (/embed/live/now) and
// the mobile app.
//
// It answers from a list and the clock (lib/station-clock.ts). The station isn't
// on the air yet, so the only list is the test copy's; everywhere else it says off.
//
//   dj          who is on the air
//   src         an address anyone can play without signing in
//   started_at  when this file began, so everybody hears the same moment
//   seconds     its true length
//   until       when the station moves on to `next`, which may be before the end
//   cues        what is on at each place in the file
import { cueAt, slotAt, type StationCue, type StationList, type StationSlot } from "./station-clock";
import { approvedOrder } from "./station-desk";
import { sql } from "./db";
import { TEST_LIST } from "./station-test-list";

export type StationSong = { title: string; src: string; seconds: number; started_at: string } & Partial<Pick<StationSlot, "until" | "cues">>;

export type StationNow = { on: true; at: string; dj: string | null; now: StationSong; next?: StationSlot | null } | { on: false; at: string };

// Every player asks once a minute, so the list is read again only this often.
const KEEP_MS = 10_000;
let kept: { at: number; list: StationList } | null = null;

/** The order a person approved. If it can't be read, what played last plays on. */
async function stationList(): Promise<StationList | null> {
  if (!stationIsTest()) return null;
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.list;
  const order = await approvedOrder(sql).catch(() => undefined);
  const list = order === undefined ? kept?.list ?? TEST_LIST : order ? { ...order, cutIns: TEST_LIST.cutIns } : TEST_LIST;
  kept = { at: Date.now(), list };
  return list;
}

/** The test copy says so on the page. */
export const stationIsTest = () => process.env.STATION_TEST === "1";

export async function stationNow(at: Date = new Date()): Promise<StationNow> {
  const list = await stationList();
  const slot = list && slotAt(list, at.getTime());
  if (!list || !slot) return { on: false, at: at.toISOString() };
  const cue = cueAt(slot, (at.getTime() - Date.parse(slot.started_at)) / 1000);
  return { on: true, at: at.toISOString(), dj: cue?.dj ?? null, now: { title: cue?.title ?? "NEON Live", ...slot }, next: slotAt(list, Date.parse(slot.until)) };
}

type Ahead = { title: string; by: string | null; dj: string | null; kind: StationCue["kind"]; at: string };

/** What is on and the next things after it, breaks included, for a DJ that plans ahead. */
export async function stationAhead(at: Date = new Date(), most = 12): Promise<{ on: boolean; at: string; now: (Ahead & { seconds_left: number }) | null; next: Ahead[] }> {
  const list = await stationList();
  const found: Ahead[] = [];
  let ms = at.getTime();
  // One slot at a time, as the players do it. A list of short files needs the most.
  for (let n = 0; list && n < most * 2 && found.length < most + 1; n++) {
    const slot = slotAt(list, ms);
    if (!slot) break;
    const start = Date.parse(slot.started_at), until = Date.parse(slot.until);
    const on = cueAt(slot, (ms - start) / 1000);
    for (const cue of slot.cues) {
      const from = start + cue.at * 1000;
      if (cue === on || (from > ms && from < until)) found.push({ title: cue.title, by: cue.by, dj: cue.dj, kind: cue.kind, at: new Date(Math.round(n ? Math.max(from, ms) : from)).toISOString() });
    }
    ms = until;
  }
  const [now, ...next] = found;
  if (!now) return { on: false, at: at.toISOString(), now: null, next: [] };
  return { on: true, at: at.toISOString(), now: { ...now, seconds_left: next[0] ? Math.max(0, Math.round((Date.parse(next[0].at) - at.getTime()) / 1000)) : 0 }, next: next.slice(0, most) };
}
