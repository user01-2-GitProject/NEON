// The station's desk: what bots handed in, what a person said about each thing,
// and what that puts on the air. Only things a person approved can be heard, and
// the station plays on from what's approved whether or not any bot is running.
import { bytesToHex } from "@/lib/hex";
import type { sql as SiteSql } from "@/lib/db";
import { readHandIn, type DjBody, type LineBody, type OrderBody } from "@/lib/station-hand-in";
import type { StationList, StationPiece } from "@/lib/station-clock";
import { soundNamed, STATION_SHOWS, STATION_SOUNDS, talksBy } from "@/lib/station-library";

type Db = typeof SiteSql;
export type State = "waiting" | "approved" | "turned_down" | "replaced";
type Row<K, B> = { id: string; kind: K; name: string; body: B; flags: string[]; state: State; word: string | null; reason: string | null; created_at: string; decided_at: string | null };
export type StationItem = Row<"dj", DjBody> | Row<"line", LineBody> | Row<"order", OrderBody>;
export type Word = { word: string; means: string };

/** A bot that goes wrong can't bury the desk. */
const MOST_WAITING = 400;

const read = (rows: Record<string, unknown>[], breaks: Break[] = []) => rows.map((r) => {
  const item = { ...r, body: JSON.parse(String(r.body)), flags: JSON.parse(String(r.flags)) } as StationItem;
  if (item.kind === "line" && item.state === "approved" && !item.body.seconds) item.flags.push("It has no recording yet, so nobody hears it. Another thumbs up tries again; the free voices have a daily limit.");
  if (item.kind !== "order") return item;
  const { list, skipped } = orderList(item.body, 0, breaks);
  if (skipped.length) item.flags.push(`Passed over for now: ${skipped.join(", ")}.`);
  if (!list) item.flags.push("Under 30 seconds of sound, so the station keeps playing what it had.");
  return item;
});

export type HandedIn = { ok: true; added: number; same: number; words: number; flags: string[] } | { ok: false; status: number; problems: string[] };

/** Puts a hand-in on the desk. Everything in it waits for a person. */
export async function handIn(db: Db, raw: string, machineId: string | null): Promise<HandedIn> {
  const sent = readHandIn(raw);
  if (!sent.ok) return { ok: false, status: 422, problems: sent.problems };
  const { items, words } = sent.handIn;
  const known = (await db`select kind, lower(name) as name, body, state from station_items where state in ('waiting', 'approved', 'turned_down')`) as { kind: string; name: string; body: string; state: State }[];
  if (known.filter((k) => k.state === "waiting").length + items.length > MOST_WAITING) {
    return { ok: false, status: 429, problems: ["Too much is waiting to be looked at. Stop here until some of it has been reviewed."] };
  }
  const djs = new Set([...known.filter((k) => k.kind === "dj" && k.state !== "turned_down").map((k) => k.name), ...items.filter((i) => i.kind === "dj").map((i) => i.name.toLowerCase())]);
  const missing = [...new Set(items.filter((i) => i.kind === "line" && !djs.has(i.name.toLowerCase())).map((i) => i.name))];
  if (missing.length) return { ok: false, status: 422, problems: missing.map((name) => `There's no DJ called "${name}" yet. Hand in the DJ first.`) };
  // Handed in before, word for word: nobody has to judge it twice.
  const told = new Set(known.filter((k) => k.kind === "line").map((k) => `${k.name}|${(JSON.parse(k.body) as LineBody).text}`));
  const fresh = items.filter((i) => {
    if (i.kind !== "line") return true;
    const key = `${i.name.toLowerCase()}|${i.body.text}`;
    if (told.has(key)) return false;
    told.add(key);
    return true;
  });
  const group = bytesToHex(crypto.getRandomValues(new Uint8Array(8)));
  if (fresh.length + words.length) {
    await db.transaction((tx) => [
      // A newer draft of a DJ takes the place of the one still waiting. Its breaks stay.
      ...fresh.filter((i) => i.kind === "dj").map((i) => tx`update station_items set state = 'replaced' where kind = 'dj' and state = 'waiting' and lower(name) = ${i.name.toLowerCase()}`),
      ...fresh.map((i) => tx`insert into station_items (hand_in, kind, name, body, flags, machine_id) values (${group}, ${i.kind}, ${i.name}, ${JSON.stringify(i.body)}, ${JSON.stringify(i.flags)}, ${machineId})`),
      ...words.map((w) => tx`insert into station_words (word, means) values (${w.word}, ${w.means}) on conflict (word) do update set means = case when excluded.means = '' then means else excluded.means end`),
    ]);
  }
  return { ok: true, added: fresh.length, same: items.length - fresh.length, words: words.length, flags: fresh.flatMap((i) => i.flags.map((f) => `${i.name}: ${f}`)).slice(0, 50) };
}

/** A person's thumb. Up puts it in, down takes it out, and both can be changed later. */
export async function judge(db: Db, id: string, up: boolean, word: string, reason: string): Promise<boolean> {
  const tag = word.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40) || null;
  const why = reason.replace(/\s+/g, " ").trim().slice(0, 500) || null;
  const [rows] = await db.transaction((tx) => [
    tx`update station_items set state = ${up ? "approved" : "turned_down"}, word = ${tag}, reason = ${why}, decided_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${id} and state <> 'replaced' returning id`,
    // One approved version of each DJ, and one order on the air.
    tx`update station_items set state = 'replaced' where ${up ? 1 : 0} = 1 and state = 'approved' and id <> ${id}
        and exists (select 1 from station_items n where n.id = ${id} and n.kind = station_items.kind and (n.kind = 'order' or (n.kind = 'dj' and lower(n.name) = lower(station_items.name))))`,
    tx`insert into station_words (word) select ${tag} where ${tag} is not null on conflict (word) do nothing`,
  ]);
  return rows.length > 0;
}

export async function saveWord(db: Db, word: string, means: string): Promise<boolean> {
  const w = word.replace(/\s+/g, " ").trim().toLowerCase();
  if (!w || w.length > 40) return false;
  await db`insert into station_words (word, means) values (${w}, ${means.trim().slice(0, 300)}) on conflict (word) do update set means = excluded.means`;
  return true;
}

export type Desk = { items: StationItem[]; words: Word[] };
export async function readDesk(db: Db): Promise<Desk> {
  const [items, words, breaks] = await Promise.all([
    db`select id, kind, name, body, flags, state, word, reason, created_at, decided_at from station_items where state <> 'replaced' order by created_at desc, rowid limit 1000`,
    db`select word, means from station_words order by created_at, word`,
    approvedBreaks(db),
  ]);
  return { items: read(items, breaks), words: words as Word[] };
}

/** What a bot may see before it makes anything: the words, what exists, and the
 * notes on its work. Notes name the DJ, so each goes back to the right bot. */
export async function forBots(db: Db) {
  const { items, words } = await readDesk(db);
  return {
    words,
    djs: items.filter((i) => i.kind === "dj").map((i) => ({ name: i.name, state: i.state })),
    songs: STATION_SOUNDS.filter((s) => s.kind === "song").map((s) => ({ title: s.title, genre: s.genre, seconds: s.seconds })),
    effects: STATION_SOUNDS.filter((s) => s.kind === "effect").map((s) => s.title),
    shows: STATION_SHOWS,
    waiting: items.filter((i) => i.state === "waiting").length,
    notes: items.filter((i) => i.decided_at).sort((a, b) => String(b.decided_at).localeCompare(String(a.decided_at))).slice(0, 200).map((i) => ({
      dj: i.kind === "order" ? null : i.name, about: i.kind === "line" ? i.body.text : i.kind === "dj" ? "The DJ" : `The play order "${i.name}"`,
      thumb: i.state === "approved" ? "up" : "down", word: i.word, reason: i.reason, at: i.decided_at,
    })),
  };
}

/** The approved DJs, as the live page introduces them. */
export async function approvedDjs(db: Db): Promise<{ name: string; body: DjBody }[]> {
  const rows = read(await db`select id, kind, name, body, flags, state, word, reason, created_at, decided_at from station_items where kind = 'dj' and state = 'approved' order by decided_at`);
  return rows.map((r) => ({ name: r.name, body: r.body as DjBody }));
}

export type Break = { id: string; dj: string; song: string | null; seconds: number };

/** The breaks that can be heard: approved and recorded. */
async function approvedBreaks(db: Db): Promise<Break[]> {
  const rows = (await db`select id, name, body from station_items where kind = 'line' and state = 'approved' and json_extract(body, '$.seconds') > 0 order by decided_at, rowid`) as { id: string; name: string; body: string }[];
  return rows.map((r) => { const { song, seconds } = JSON.parse(r.body) as LineBody; return { id: r.id, dj: r.name, song, seconds: seconds ?? 0 }; });
}

/** Is this break's recording one anybody may hear? */
export async function breakIsOn(db: Db, id: string): Promise<boolean> {
  return (await db`select 1 from station_items where id = ${id} and kind = 'line' and state = 'approved' and json_extract(body, '$.seconds') > 0`).length > 0;
}
export const breakSrc = (id: string) => `/embed/live/audio/break-${id}.mp3`;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Turns an approved order into something the clock can play. A step with no
 * sound yet is passed over, and said so, never left as silence. */
export function orderList(order: OrderBody, from: number, breaks: Break[] = []): { list: StationList | null; skipped: string[] } {
  const reels: StationPiece[] = [];
  const skipped = new Set<string>();
  const turn = new Map<string, number>();
  for (const [i, step] of order.play.entries()) {
    if ("show" in step) { skipped.add(`${step.show} (shows aren't connected to the test station yet)`); continue; }
    if ("talk" in step) {
      // A break about a song is only said right before that song.
      const after = order.play[i + 1];
      const own = breaks.filter((b) => same(b.dj, step.talk) && (!b.song || (after && "song" in after && same(b.song, after.song))));
      const fits = own.some((b) => b.song) ? own.filter((b) => b.song) : own;
      const talks = fits.length ? fits.map((b) => ({ src: breakSrc(b.id), seconds: b.seconds, title: `${b.dj} is talking`, dj: b.dj })) : talksBy(step.talk);
      const about = `${step.talk.toLowerCase()}|${fits[0]?.song ?? ""}`;
      const n = turn.get(about) ?? 0;
      turn.set(about, n + 1);
      if (!talks.length) { skipped.add(`${step.talk} (no voice recorded yet)`); continue; }
      const said = talks[n % talks.length];
      reels.push({ src: said.src, seconds: said.seconds, cues: [{ at: 0, title: said.title, by: null, dj: said.dj, kind: "talk" }] });
      continue;
    }
    const sound = "song" in step ? soundNamed("song", step.song) : soundNamed("effect", step.effect);
    if (!sound) continue;
    reels.push({ src: sound.src, seconds: sound.seconds, cues: [{ at: 0, title: sound.kind === "song" ? sound.title : "NEON Live", by: sound.by, dj: null, kind: sound.kind === "song" ? "song" : "talk" }] });
  }
  // A few seconds of effects alone, round and round, isn't a station.
  const enough = reels.reduce((sum, r) => sum + r.seconds, 0) >= 30;
  return { list: enough ? { reels, from } : null, skipped: [...skipped] };
}

export async function approvedOrder(db: Db): Promise<StationList | null> {
  const [row] = (await db`select body, decided_at from station_items where kind = 'order' and state = 'approved' order by decided_at desc limit 1`) as { body: string; decided_at: string }[];
  return row ? orderList(JSON.parse(row.body) as OrderBody, Date.parse(row.decided_at), await approvedBreaks(db)).list : null;
}
