// The crew's Datekeeper: plain code, no model. Models don't know what day it
// is, so a script that says "happy Monday" on a Saturday sails past them.
// This checks what the script says about the day against the real air date
// in the show's time zone and returns "wrong" notes for any mismatch.

import type { FactCheckNote } from "@/lib/fact-check";

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

export interface AirDate {
  year: number;
  month: number; // 1-12
  day: number;
  weekday: number; // 0 = Sunday
  label: string; // "Saturday, December 5, 2026"
}

export function airDateIn(timeZone: string | null | undefined, at: Date = new Date()): AirDate {
  let tz = timeZone || "America/New_York";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
  } catch {
    tz = "America/New_York";
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", weekday: "long" })
      .formatToParts(at)
      .map((p) => [p.type, p.value]),
  );
  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const weekday = WEEKDAYS.indexOf(String(parts.weekday).toLowerCase());
  return { year, month, day, weekday, label: `${parts.weekday}, ${MONTHS[month - 1][0].toUpperCase()}${MONTHS[month - 1].slice(1)} ${day}, ${year}` };
}

const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const wd = WEEKDAYS.join("|");
const mo = MONTHS.join("|");

function excerptAt(script: string, index: number, length: number): string {
  return script.slice(index, index + length).replace(/\s+/g, " ").trim().slice(0, 160);
}

function weekdayOf(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Mismatches between what the script says about "today" and the air date. */
export function checkDates(script: string, air: AirDate): FactCheckNote[] {
  const notes: FactCheckNote[] = [];
  const seen = new Set<string>();
  const add = (message: string, excerpt: string) => {
    const key = message.toLowerCase();
    if (seen.has(key) || notes.length >= 6) return;
    seen.add(key);
    notes.push({ kind: "wrong", message: message.slice(0, 240), excerpt });
  };
  const text = (script || "").replace(/’/g, "'");
  const today = WEEKDAYS[air.weekday];

  // "happy Monday", "today is Monday", "it's Monday", "this fine Monday morning".
  // Not "on this Sunday": in a story it is the Sunday being told about
  // (You Play To Win The Game, Dec 24, on a 1968 game).
  const dayRe = new RegExp(
    `\\b(happy|today is|today's|it's|it is|this fine|this beautiful|good)\\s+(${wd})\\b(?!\\s*,?\\s*(?:${mo}))`,
    "gi",
  );
  for (const m of text.matchAll(dayRe)) {
    const said = m[2].toLowerCase();
    if (said !== today) {
      add(`Says it is ${cap(said)}, but this episode airs ${air.label}.`, excerptAt(text, m.index ?? 0, m[0].length));
    }
  }

  // "Monday, December 4" (optionally with a year): the weekday must match that date.
  const fullRe = new RegExp(`\\b(${wd}),?\\s+(${mo})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, "gi");
  for (const m of text.matchAll(fullRe)) {
    const said = WEEKDAYS.indexOf(m[1].toLowerCase());
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    const day = Number(m[3]);
    const year = m[4] ? Number(m[4]) : air.year;
    if (day < 1 || day > 31) continue;
    const real = weekdayOf(year, month, day);
    if (real !== said) {
      add(`${cap(m[2])} ${day}, ${year} is a ${cap(WEEKDAYS[real])}, not a ${cap(m[1])}.`, excerptAt(text, m.index ?? 0, m[0].length));
    }
  }

  // "today, December 4" / "today is December 4" / "it's December 4th"
  const dateRe = new RegExp(`\\b(today is|today[,:]?|it's|it is)\\s+(?:(?:${wd}),?\\s+)?(${mo})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`, "gi");
  for (const m of text.matchAll(dateRe)) {
    const month = MONTHS.indexOf(m[2].toLowerCase()) + 1;
    const day = Number(m[3]);
    const year = m[4] ? Number(m[4]) : air.year;
    if (month !== air.month || day !== air.day || year !== air.year) {
      add(`Says today is ${cap(m[2])} ${day}, ${year}, but this episode airs ${air.label}.`, excerptAt(text, m.index ?? 0, m[0].length));
    }
  }

  // A year said as the current one: "here in 2025", "this year, 2025"
  const yearRe = /\b(here in|this year,?|it's|it is|welcome to)\s+(20\d{2})\b/gi;
  for (const m of text.matchAll(yearRe)) {
    if (Number(m[2]) !== air.year) {
      add(`Says the year is ${m[2]}, but this episode airs in ${air.year}.`, excerptAt(text, m.index ?? 0, m[0].length));
    }
  }

  return notes;
}
