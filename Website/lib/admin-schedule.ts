// The admin page's network schedule (jimmy, 2026-12-15): one week grid of
// every show, built from the same cadence code the scheduler runs, so the
// grid is the single source of truth for when each show airs.

import { cadenceLabel, firstSlot, nextSlotAfter } from "@/lib/cadence";
import { GENRE_SLUGS, MAX_SHOW_GENRES } from "@/lib/show-spec";

export const ADMIN_TIMEZONE = "America/Detroit";
// Sunday first, like jimmy's schedule sheet.
export const WEEK_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export type ScheduleShow = {
  id: string;
  title: string;
  cadence: string;
  schedule_time: string;
  timezone: string;
  air_days?: number[] | null;
  next_run_at?: string | null;
  is_active: boolean | number;
  made_with_muse?: boolean | number | null;
};

export function adminListing(show: ScheduleShow): ScheduleShow {
  if (show.cadence === "manual" && show.made_with_muse && show.id === "c311cb0e-cea5-47dc-af10-26dce371ed51") {
    return { ...show, cadence: "weekdays" };
  }
  return show;
}

/** One airing in the week grid, in the admin time zone. day: 0 = Sunday. */
export type Airing = { showId: string; title: string; day: number; hour: number; minute: number; paused: boolean };

function wallClock(at: Date, timeZone: string): { day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  return { day, hour: Number(get("hour")) % 24, minute: Number(get("minute")) };
}

/**
 * Every airing of a show in the 7 days from `now`. Paused shows still get
 * their slots (marked paused), so the grid shows the plan, not just what runs.
 */
export function weeklyAirings(show: ScheduleShow, now: Date = new Date(), timeZone: string = ADMIN_TIMEZONE): Airing[] {
  if (show.cadence === "manual") return [];
  const end = now.getTime() + 7 * 24 * 3600 * 1000;
  let slot: Date | null;
  if (show.cadence === "weekly") {
    // Weekly airs on the weekday of its next run; without one, its first slot.
    slot = show.next_run_at ? new Date(show.next_run_at) : firstSlot(show.cadence, show.schedule_time, show.timezone, now, show.air_days);
    while (slot && slot.getTime() < now.getTime()) slot = nextSlotAfter(show, slot);
  } else {
    slot = firstSlot(show.cadence, show.schedule_time, show.timezone, now, show.air_days);
  }
  const out: Airing[] = [];
  const paused = !show.is_active;
  for (let i = 0; slot && slot.getTime() < end && i < 30; i++) {
    out.push({ showId: show.id, title: show.title, paused, ...wallClock(slot, timeZone) });
    slot = nextSlotAfter(show, slot);
  }
  return out;
}

/** grid[hour][day] = airings in that hour, sorted by minute then title. */
export function weekGrid(shows: ScheduleShow[], now: Date = new Date(), timeZone: string = ADMIN_TIMEZONE): Airing[][][] {
  const grid: Airing[][][] = Array.from({ length: 24 }, () => Array.from({ length: 7 }, () => [] as Airing[]));
  for (const show of shows) {
    for (const airing of weeklyAirings(show, now, timeZone)) grid[airing.hour][airing.day].push(airing);
  }
  for (const row of grid) for (const cell of row) cell.sort((a, b) => a.minute - b.minute || a.title.localeCompare(b.title));
  return grid;
}

/** "5:01 AM" style label for an airing. */
export function airingTime(hour: number, minute: number): string {
  const h = hour % 12 === 0 ? 12 : hour % 12;
  return `${h}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** "Weekdays (Mon–Fri) · 5:01 AM" for the show table. */
export function scheduleSummary(show: ScheduleShow): string {
  if (show.cadence === "manual") return cadenceLabel("manual");
  const m = /^(\d{2}):(\d{2})$/.exec(show.schedule_time);
  const time = m ? airingTime(Number(m[1]), Number(m[2])) : show.schedule_time;
  const zone = show.timezone === ADMIN_TIMEZONE ? "" : ` (${show.timezone})`;
  return `${cadenceLabel(show.cadence, show.air_days)} · ${time}${zone}`;
}

/** Genre tags from the admin page: known slugs only, no repeats, at most MAX_SHOW_GENRES. */
export function parseGenreTags(input: unknown): { value: string[] } | { error: string } {
  if (!Array.isArray(input)) return { error: "Genres must be a list." };
  const picked = [...new Set(input.filter((g): g is string => typeof g === "string").map((g) => g.trim()).filter(Boolean))];
  const unknown = picked.find((g) => !GENRE_SLUGS.includes(g));
  if (unknown) return { error: `"${unknown}" isn't one of our genres.` };
  if (picked.length > MAX_SHOW_GENRES) return { error: `Pick at most ${MAX_SHOW_GENRES} genres.` };
  return { value: picked };
}
