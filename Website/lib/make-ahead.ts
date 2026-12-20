// When the scheduler starts making a show's next episode.
//
// Every scheduled episode now comes out exactly at its slot: it may be made
// earlier, waits as status 'scheduled', and lib/publish-due.ts flips it to
// 'published' at the slot (a one-minute cron in worker.ts).
//
// - Fresh shows (news, sports, current events; lib/show-kind.ts) start in the two
//   hours before air, so the facts stay as new as they can be.
// - Every other show is made ahead of air, at its own quiet hour overnight
//   (network time), so renders are spread out instead of piling up at air
//   time. If that hour is missed (a failure, a slot added late), it still
//   starts once air is AHEAD_LATEST_HOURS away.
import { needsFreshEpisodes, type ShowKindInput } from "@/lib/show-kind";

// The dispatcher runs once an hour. The reputation manager adds ~1-2 min
// to each run (and may trigger a rewrite), so the lead time accounts for
// script + reputation check + possible rewrite + TTS.
export const FRESH_LEAD_MINUTES = 150;
export const AHEAD_MAX_HOURS = 48;
export const AHEAD_LATEST_HOURS = 6;
export const NETWORK_TIME_ZONE = "America/New_York";
// Overnight hours (network time) when nothing fresh airs: 10 PM to 3 AM.
export const QUIET_HOURS = [22, 23, 0, 1, 2, 3];

export function makesAhead(show: ShowKindInput): boolean {
  return !needsFreshEpisodes(show);
}

/** The overnight hour this show's episodes are made in, spread by show id. */
export function quietHourFor(showId: string): number {
  let h = 0;
  for (let i = 0; i < showId.length; i++) h = (h * 31 + showId.charCodeAt(i)) >>> 0;
  return QUIET_HOURS[h % QUIET_HOURS.length];
}

function hourIn(at: Date, timeZone: string): number {
  const hour = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", hour: "2-digit" }).format(at);
  return Number(hour) % 24;
}

export interface UpcomingShow extends ShowKindInput {
  id: string;
  next_run_at: string;
}

/** Should the episode for the show's next slot start being made now? */
export function shouldStartEpisode(show: UpcomingShow, now: Date = new Date()): boolean {
  const slot = Date.parse(show.next_run_at);
  if (!Number.isFinite(slot)) return false;
  const untilAir = slot - now.getTime();
  if (!makesAhead(show)) return untilAir <= FRESH_LEAD_MINUTES * 60_000;
  if (untilAir <= AHEAD_LATEST_HOURS * 3_600_000) return true;
  if (untilAir > AHEAD_MAX_HOURS * 3_600_000) return false;
  return hourIn(now, NETWORK_TIME_ZONE) === quietHourFor(show.id);
}

/** Words for the wizard and the edit page, after a bold "Made close to air." / "Made ahead of time." */
export function makeAheadLine(fresh: boolean): string {
  return fresh
    ? "News, sports and current-events episodes are made in the two hours before they come out, so the facts stay fresh."
    : "This show doesn't depend on the news, so each episode is made overnight before it airs. It still comes out right on time.";
}
