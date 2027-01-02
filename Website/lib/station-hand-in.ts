// What a bot (or a person pasting for it) hands in for NEON Live: a DJ, breaks,
// a play order or the word list. This checks it and says what's wrong in words a
// bot can act on. Nothing here is stored or aired (lib/station-desk.ts).
//
// Only what would break the station or its one firm rule is refused. The rest of
// the station's standards are for people to judge, so those come back as flags.
import { showNamed, soundNamed, STATION_SHOWS, STATION_SOUNDS } from "@/lib/station-library";

export type DjBody = { personality: string; music: string; hours: string[]; voice: string };
/** `seconds`: how long its recording is, once it has one (lib/station-voice.ts). */
export type LineBody = { text: string; song: string | null; effect: string | null; seconds?: number };
export type Play = { song: string } | { effect: string } | { talk: string } | { show: string };
export type OrderBody = { play: Play[] };
export type NewItem = { kind: "dj"; name: string; body: DjBody; flags: string[] } | { kind: "line"; name: string; body: LineBody; flags: string[] } | { kind: "order"; name: string; body: OrderBody; flags: string[] };
export type HandIn = { items: NewItem[]; words: { word: string; means: string }[] };

export const HAND_IN_MAX = 64 * 1024;
const MOST_LINES = 50;
const MOST_PLAYS = 200;

const text = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const count = (s: string) => s.split(/\s+/).filter(Boolean).length;
const list = (names: string[]) => names.join(", ");
// The firm rule: that voice and name belong to other shows.
const STERLING = /\bsterling\b/i;

/** Things about a break a person may want to look at twice. */
export function lineFlags(line: string): string[] {
  const words = count(line);
  const flags: string[] = [];
  if (words < 15) flags.push(`Short: ${words} words.`);
  if (words > 60) flags.push(`Long: ${words} words, about ${Math.round(words / 2.7)} seconds.`);
  if ((line.match(/[.!?]+(?=\s|$|["'”’])/g) ?? []).length < 2) flags.push("One sentence.");
  if (/[*_#<>[\]{}|]|https?:|www\./i.test(line)) flags.push("Has something in it that can't be read out loud.");
  if (/\d/.test(line)) flags.push("Has a number in it. Spell it out, and check it isn't a date or a price.");
  return flags;
}

/** Takes the JSON out of what a chat bot wrote around it. */
function readJson(raw: string): unknown {
  const fenced = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1]);
  // No code box: from the first bracket to the last one, so "Here you go!" does no harm.
  const tries = fenced.length ? fenced : [raw.match(/[[{][\s\S]*[\]}]/)?.[0] ?? raw];
  const found = tries.map((t) => JSON.parse(t.replace(/^\uFEFF/, "").trim()) as unknown);
  return found.length === 1 ? found[0] : found.flat();
}

export function readHandIn(raw: string): { ok: true; handIn: HandIn } | { ok: false; problems: string[] } {
  let sent: unknown;
  try {
    sent = readJson(raw);
  } catch {
    return { ok: false, problems: ["This can't be read. Ask the bot to send it again as JSON only, with straight quotes and no comma after the last item."] };
  }
  const problems: string[] = [];
  const out: HandIn = { items: [], words: [] };
  const all = Array.isArray(sent) ? sent : [sent];
  if (all.length > 20) return { ok: false, problems: ["Hand in 20 things at most at a time."] };
  for (const [i, one] of all.entries()) {
    const at = all.length > 1 ? `Number ${i + 1}: ` : "";
    const say = (problem: string) => problems.push(at + problem);
    const it = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    if (it.kind === "dj") readDj(it, out, say);
    else if (it.kind === "lines") readLines(it.lines, text(it.dj), "dj", out, say);
    else if (it.kind === "order") readOrder(it, out, say);
    else if (it.kind === "words") readWords(it.words, out, say);
    else say('"kind" has to be "dj", "lines", "order" or "words".');
  }
  return problems.length ? { ok: false, problems } : { ok: true, handIn: out };
}

type Say = (problem: string) => void;

function nameOk(name: string, field: string, say: Say): boolean {
  if (!name) say(`"${field}" is missing.`);
  else if (name.length > 60) say(`"${field}" is longer than 60 letters.`);
  else if (STERLING.test(name)) say("That name is taken by another NEON show. Pick a different one.");
  else return true;
  return false;
}

function readDj(it: Record<string, unknown>, out: HandIn, say: Say) {
  const name = text(it.name);
  if (!nameOk(name, "name", say)) return;
  const body: DjBody = { personality: text(it.personality).slice(0, 1200), music: text(it.music).slice(0, 600), voice: text(it.voice).slice(0, 120), hours: [] };
  if (!body.personality) say('"personality" is missing. Two or three sentences on who they are and how they talk.');
  if (!body.music) say('"music" is missing. The style, the instruments, the speed and the mood.');
  if (STERLING.test(`${body.personality} ${body.music} ${body.voice}`)) say("Leave Sterling out. That name and voice belong to another NEON show.");
  const hours = it.hours === undefined || it.hours === null ? [] : Array.isArray(it.hours) ? it.hours : [it.hours];
  for (const h of hours) {
    const range = text(h).replace(/[–—]/g, "-").replace(/\s/g, "");
    if (/^([01]\d|2[0-4]):[0-5]\d-([01]\d|2[0-4]):[0-5]\d$/.test(range)) body.hours.push(range);
    else say(`"hours" has "${text(h).slice(0, 40)}". Write it like "06:00-09:00", Eastern time.`);
  }
  out.items.push({ kind: "dj", name, body, flags: body.voice ? [] : ["No voice yet."] });
  if (it.lines !== undefined) readLines(it.lines, name, "name", out, say);
}

function readLines(lines: unknown, dj: string, field: string, out: HandIn, say: Say) {
  if (field === "dj" && !nameOk(dj, field, say)) return;
  if (!Array.isArray(lines) || !lines.length) return say('"lines" has to be a list with at least one break in it.');
  if (lines.length > MOST_LINES) return say(`${lines.length} breaks is too many at once. ${MOST_LINES} at most.`);
  for (const [i, one] of lines.entries()) {
    const it = (one && typeof one === "object" ? one : { text: one }) as Record<string, unknown>;
    const line = text(it.text);
    const n = `Break ${i + 1}`;
    if (!line) { say(`${n} has no text.`); continue; }
    if (line.length > 700) { say(`${n} is too long to say between songs. 60 words at most.`); continue; }
    if (STERLING.test(line)) { say(`${n} uses Sterling's name. Leave it out.`); continue; }
    const song = text(it.song) || null;
    const effect = text(it.effect) || null;
    if (effect && !soundNamed("effect", effect)) { say(`${n} asks for the sound "${effect.slice(0, 40)}". The sounds are: ${effects()}.`); continue; }
    const flags = lineFlags(line);
    if (song && !soundNamed("song", song)) flags.push(`It's for "${song.slice(0, 80)}", a song the station doesn't have yet.`);
    out.items.push({ kind: "line", name: dj, body: { text: line, song: song?.slice(0, 120) ?? null, effect }, flags });
  }
}

const effects = () => list(STATION_SOUNDS.filter((s) => s.kind === "effect").map((s) => s.title));

function readOrder(it: Record<string, unknown>, out: HandIn, say: Say) {
  const name = text(it.name).slice(0, 60) || "Play order";
  const flags: string[] = [];
  if (!Array.isArray(it.play) || !it.play.length) return say('"play" has to be a list with at least one thing in it.');
  if (it.play.length > MOST_PLAYS) return say(`${it.play.length} things is too many. ${MOST_PLAYS} at most, because it starts again at the end.`);
  const play: Play[] = [];
  let songs = 0;
  for (const [i, one] of it.play.entries()) {
    const step = (one && typeof one === "object" ? one : {}) as Record<string, unknown>;
    const n = `Step ${i + 1}`;
    const song = text(step.song), effect = text(step.effect), talk = text(step.talk), show = text(step.show);
    if ([song, effect, talk, show].filter(Boolean).length !== 1) { say(`${n} needs exactly one of "song", "effect", "talk" or "show".`); continue; }
    if (song) {
      const known = soundNamed("song", song);
      if (!known) say(`${n}: the station has no song called "${song.slice(0, 80)}". It has: ${list(STATION_SOUNDS.filter((s) => s.kind === "song").map((s) => s.title))}.`);
      else { play.push({ song: known.title }); songs += 1; }
    } else if (effect) {
      const known = soundNamed("effect", effect);
      if (!known) say(`${n}: there's no sound called "${effect.slice(0, 40)}". The sounds are: ${effects()}.`);
      else play.push({ effect: known.title });
    } else if (talk) {
      if (nameOk(talk, "talk", say)) play.push({ talk });
    } else {
      const known = showNamed(show);
      if (!known) say(`${n}: "${show.slice(0, 80)}" can't play here. The shows are: ${list(STATION_SHOWS)}.`);
      else play.push({ show: known });
    }
  }
  if (!songs) flags.push("No songs in it.");
  out.items.push({ kind: "order", name, body: { play }, flags });
}

function readWords(words: unknown, out: HandIn, say: Say) {
  if (!Array.isArray(words) || !words.length) return say('"words" has to be a list like [{ "word": "stiff", "means": "sounds read, not said" }].');
  if (words.length > 100) return say("100 words at most.");
  for (const one of words) {
    const it = (one && typeof one === "object" ? one : { word: one }) as Record<string, unknown>;
    const word = text(it.word).toLowerCase();
    if (!word || word.length > 40) say("Each word needs a \"word\" of up to 40 letters.");
    else out.words.push({ word, means: text(it.means).slice(0, 300) });
  }
}
