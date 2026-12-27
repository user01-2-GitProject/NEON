// Scheduled lives (PLAN.md L1). jimmy, Matt, or an agent token one of them
// made, sets a live for a time from the message board. That makes a live
// session with a start time, length and topic, plus a pinned thread in the
// message board's Live category where members post questions ahead of time.
// The every-minute timer (LIVE_DUE_SQL) puts it on air at its start time and
// ends it when its length is up.
import type { Caller } from "@/lib/current-user";
import { LiveError, UUID_RE, isLiveOwner } from "@/lib/live";
import { zonedToUtc } from "@/lib/cadence";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const LIVE_TIME_ZONE = "America/New_York";
export const LIVE_LENGTHS = [15, 30, 45, 60, 90, 120] as const;
export const SCHEDULE_TITLE_MAX = 120;
export const SCHEDULE_TOPIC_MAX = 200;
export const SCHEDULE_NOTE_MAX = 2000;
export const SCHEDULE_DAYS_AHEAD = 90;

export type ScheduledLive = {
  id: string;
  title: string;
  topic: string | null;
  status: "scheduled" | "live" | "ended";
  starts_at: string;
  started_at: string | null;
  length_minutes: number;
  show_id: string | null;
  show_title: string | null;
  forum_thread_id: string | null;
};

export type NewSchedule = {
  title: string;
  topic: string;
  note: string | null;
  startsAt: string;
  lengthMinutes: number;
  showId: string | null;
};

function fields(body: unknown): Record<string, unknown> {
  return body !== null && typeof body === "object" ? Object.fromEntries(Object.entries(body)) : {};
}

function text(value: unknown, field: string, max: number, required: boolean): string | null {
  if (typeof value !== "string" || !value.trim()) {
    if (required) throw new LiveError(`${field} is required`, 400);
    return null;
  }
  const clean = field === "note" ? value.trim() : value.replace(/\s+/g, " ").trim();
  if (clean.length > max) throw new LiveError(`${field} is limited to ${max} characters`, 400);
  return clean;
}

/** "2026-12-28" + "20:00" Eastern → the UTC instant, as ISO text. */
export function easternToIso(date: string, time: string): string {
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const t = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!d || !t) throw new LiveError("Pick a date and a time.", 400);
  const [year, month, day, hour, minute] = [Number(d[1]), Number(d[2]), Number(d[3]), Number(t[1]), Number(t[2])];
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) throw new LiveError("Pick a date and a time.", 400);
  return zonedToUtc(year, month, day, hour, minute, LIVE_TIME_ZONE).toISOString();
}

/** "Sun, Dec 28 · 8:00 PM ET" */
export function easternLabel(iso: string): string {
  const at = new Date(iso);
  const day = at.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: LIVE_TIME_ZONE });
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: LIVE_TIME_ZONE });
  return `${day} · ${time} ET`;
}

export function checkSchedule(body: unknown, now: Date = new Date()): NewSchedule {
  const input = fields(body);
  const title = text(input.title, "title", SCHEDULE_TITLE_MAX, true) as string;
  const topic = text(input.topic, "topic", SCHEDULE_TOPIC_MAX, true) as string;
  const note = text(input.note, "note", SCHEDULE_NOTE_MAX, false);
  let startsAt: string;
  if (typeof input.starts_at === "string" && input.starts_at) {
    const parsed = Date.parse(input.starts_at);
    if (Number.isNaN(parsed)) throw new LiveError("starts_at must be a date and time", 400);
    startsAt = new Date(parsed).toISOString();
  } else {
    startsAt = easternToIso(String(input.date ?? ""), String(input.time ?? ""));
  }
  const at = Date.parse(startsAt);
  if (at < now.getTime() - 60_000) throw new LiveError("That time has already passed.", 400);
  if (at > now.getTime() + SCHEDULE_DAYS_AHEAD * 86_400_000) throw new LiveError(`Schedule it within the next ${SCHEDULE_DAYS_AHEAD} days.`, 400);
  const lengthMinutes = Number(input.length_minutes ?? 45);
  if (!(LIVE_LENGTHS as readonly number[]).includes(lengthMinutes)) throw new LiveError(`length_minutes must be one of ${LIVE_LENGTHS.join(", ")}`, 400);
  const showId = input.show_id == null || input.show_id === "" ? null : input.show_id;
  if (showId !== null && (typeof showId !== "string" || !UUID_RE.test(showId))) throw new LiveError("invalid show_id", 400);
  return { title, topic, note, startsAt, lengthMinutes, showId };
}

function threadBody(input: NewSchedule, showTitle: string | null): string {
  const lines = [
    `NEON is going live: ${easternLabel(input.startsAt)}, for ${input.lengthMinutes} minutes.`,
    "",
    `Topic: ${input.topic}`,
  ];
  if (showTitle) lines.push(`Hosts: ${showTitle}`);
  if (input.note) lines.push("", input.note);
  lines.push("", "Post your questions here ahead of time. The hosts get them with the topic. At show time, open the LIVE tab to listen and chat.");
  return lines.join("\n");
}

/** Owners (and their agent tokens) only. Makes the session and its pinned thread. */
export async function scheduleLive(db: SqlFn, caller: Caller, input: NewSchedule): Promise<{ session: ScheduledLive; thread_id: string }> {
  if (!isLiveOwner(caller)) throw new LiveError("Only jimmy, Matt and the agents they ask can schedule a live.", 403);
  let showTitle: string | null = null;
  if (input.showId) {
    const shows = (await db`select title from shows where id = ${input.showId} limit 1`) as { title: string }[];
    if (!shows[0]) throw new LiveError("We couldn't find that show.", 400);
    showTitle = shows[0].title;
  }
  const clash = (await db`
    select title from live_sessions
    where starts_at is not null and status in ('scheduled', 'live')
      and starts_at < strftime('%Y-%m-%dT%H:%M:%fZ', ${input.startsAt}, '+' || ${input.lengthMinutes} || ' minutes')
      and strftime('%Y-%m-%dT%H:%M:%fZ', starts_at, '+' || length_minutes || ' minutes') > ${input.startsAt}
    limit 1
  `) as { title: string }[];
  if (clash[0]) throw new LiveError(`That overlaps "${clash[0].title}". Pick another time.`, 409);

  const sessions = (await db`
    insert into live_sessions (title, show_id, created_by, starts_at, length_minutes, topic)
    values (${input.title}, ${input.showId}, ${caller.userId}, ${input.startsAt}, ${input.lengthMinutes}, ${input.topic})
    returning id
  `) as { id: string }[];
  const sessionId = sessions[0].id;
  const threads = (await db`
    insert into forum_threads (user_id, category, title, body, pinned)
    values (${caller.userId}, 'live', ${`LIVE: ${input.title} · ${easternLabel(input.startsAt)}`.slice(0, 120)}, ${threadBody(input, showTitle)}, 1)
    returning id
  `) as { id: string }[];
  const threadId = threads[0].id;
  await db`update live_sessions set forum_thread_id = ${threadId} where id = ${sessionId}`;
  const session = (await getScheduled(db, sessionId)) as ScheduledLive;
  return { session, thread_id: threadId };
}

export async function getScheduled(db: SqlFn, id: string): Promise<ScheduledLive | null> {
  if (!UUID_RE.test(id)) return null;
  const rows = (await db`
    select s.id, s.title, s.topic, s.status, s.starts_at, s.started_at, s.length_minutes, s.show_id, sh.title as show_title, s.forum_thread_id
    from live_sessions s left join shows sh on sh.id = s.show_id
    where s.id = ${id} and s.starts_at is not null limit 1
  `) as ScheduledLive[];
  return rows[0] ?? null;
}

/** On air now first, then what's coming up, soonest first. */
export async function listUpcoming(db: SqlFn, limit = 12): Promise<ScheduledLive[]> {
  return (await db`
    select s.id, s.title, s.topic, s.status, s.starts_at, s.started_at, s.length_minutes, s.show_id, sh.title as show_title, s.forum_thread_id
    from live_sessions s left join shows sh on sh.id = s.show_id
    where s.starts_at is not null and s.status in ('scheduled', 'live') and not s.is_channel
    order by s.status = 'live' desc, s.starts_at asc
    limit ${limit}
  `) as ScheduledLive[];
}

/** The scheduled live on air right now, if any (L2 has it take over the LIVE window). */
export async function liveNow(db: SqlFn): Promise<ScheduledLive | null> {
  const rows = (await db`
    select s.id, s.title, s.topic, s.status, s.starts_at, s.started_at, s.length_minutes, s.show_id, sh.title as show_title, s.forum_thread_id
    from live_sessions s left join shows sh on sh.id = s.show_id
    where s.starts_at is not null and s.status = 'live' and not s.is_channel
    order by s.starts_at desc limit 1
  `) as ScheduledLive[];
  return rows[0] ?? null;
}

/** Questions members posted on the live's message board thread, newest last, for the hosts. */
export async function boardQuestions(db: SqlFn, threadId: string | null, limit = 6): Promise<{ name: string; body: string }[]> {
  if (!threadId || !UUID_RE.test(threadId)) return [];
  const rows = (await db`
    select coalesce(nullif(u.display_name, ''), nullif(u.username, ''), 'A listener') as name, r.body
    from forum_replies r join users u on u.id = r.user_id
    where r.thread_id = ${threadId} and not r.hidden
    order by r.created_at desc limit ${limit}
  `) as { name: string; body: string }[];
  return rows.reverse().map((r) => ({ name: r.name.slice(0, 40), body: r.body.replace(/\s+/g, " ").slice(0, 400) }));
}
