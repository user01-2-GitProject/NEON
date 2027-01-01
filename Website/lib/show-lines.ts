// Everything NEON chose for a show, as plain lines a person can change, like or
// dislike one at a time (jimmy, Dec 30 2026: "identify what they like and dont
// like a bit easier but we want as little friction as possible").
//
// There is no second copy to keep in step. The lines are read out of the show's
// own setup and written back into the same place, which is what the writer reads
// before every episode, so the next episode follows a change. Edit show keeps
// working on the same setup.
// Pure: no network and no database. The route is app/api/shows/[id]/lines.

import { CASTING_VOICES, HEADINGS, HEADING_ORDER, LOOK_UP_CHARS, MAX_MINUTES, MIN_MINUTES, NAME, isShrug, line } from "@/lib/four-questions";
import type { ShowSpec } from "@/lib/show-spec";
import { KOKORO_VOICES, POCKET_VOICES, VOICE_CATALOG, creditedLabel, sameVoice, voiceLabel } from "@/lib/voices";

export type Feeling = "like" | "dislike";

export interface ShowLine {
  key: string;
  label: string;
  value: string;
  kind: "text" | "number" | "choice";
  max?: number;
  choices?: { value: string; label: string }[];
  /** Can't be left empty. A list item that isn't required is removed when emptied. */
  required: boolean;
  /** Has like and dislike buttons. */
  can_rate: boolean;
  feeling: Feeling | null;
}

export interface LineGroup {
  id: string;
  label: string;
  lines: ShowLine[];
  /** Set when a line can be added: send this key with a value. */
  add?: { key: string; label: string; max: number };
}

export interface LineChange {
  key: string;
  /** The value the person was looking at, so a change made elsewhere isn't lost. */
  was?: string;
  value?: string;
  feeling?: Feeling | null;
}

export class LineError extends Error {
  constructor(message: string, readonly key: string, readonly code: "value" | "changed" | "unknown") {
    super(message);
  }
}

const GENRE_LABELS: Record<string, string> = {
  "": "None", news: "News", sports: "Sports", comedy: "Comedy", tech: "Sci-Tech", entertainment: "Media",
  "true-crime": "Justice", global: "Global", history: "History", parenting: "Parenting",
};
/** These are held until their facts are checked, so they need facts to look up. */
const NEEDS_FACTS = ["news", "sports", "global"];
const LANGUAGES = [{ value: "clean", label: "Clean" }, { value: "swearing", label: "Swearing is fine" }];
const CLEAN_ROW = "Language: keep it clean.";
const SWEARING_ROW = "Language: explicit is fine.";
const OWNER_WINS = "These win when anything below disagrees.";
const EDITS_WIN = "The owner has changed lines below since writing these, so what's below wins.";
const FEELINGS_RULE = "Do more of the likes. Stop doing the dislikes, even where this setup asks for them, and do something else that fits the show.";

interface Row { text: string }
interface Section { heading: string; rows: Row[] }
interface Entry extends Omit<ShowLine, "feeling"> { group: string; set: (value: string) => void }

function parse(body: string): Section[] {
  const out: Section[] = [{ heading: "", rows: [] }];
  for (const text of body.replace(/\r\n/g, "\n").split("\n")) {
    const m = /^##\s+(.+?)\s*$/.exec(text);
    if (m) out.push({ heading: m[1], rows: [] });
    else out[out.length - 1].rows.push({ text });
  }
  return out;
}

const print = (doc: Section[]): string =>
  doc
    .map((s) => ({ heading: s.heading, text: s.rows.map((r) => r.text).join("\n").replace(/\n{3,}/g, "\n\n").trim() }))
    .filter((s) => s.text)
    .map((s) => (s.heading ? `## ${s.heading}\n${s.text}` : s.text))
    .join("\n\n");

const word = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "gu");

/** One show being read or changed. */
function open(spec: ShowSpec, kokoro = false, machines = false) {
  const next: ShowSpec = { ...spec, hosts: spec.hosts.map((h) => ({ ...h })), genres: [...spec.genres] };
  const doc = parse(spec.body);
  const find = (heading: string) => doc.find((s) => s.heading === heading);
  const need = (heading: string): Section => {
    const have = find(heading);
    if (have) return have;
    const made: Section = { heading, rows: [] };
    const after = HEADING_ORDER.slice(HEADING_ORDER.indexOf(heading) + 1);
    const at = doc.findIndex((s) => after.includes(s.heading));
    if (at === -1) doc.push(made);
    else doc.splice(at, 0, made);
    return made;
  };
  const drop = (heading: string, row: Row) => {
    const s = find(heading);
    if (s) s.rows = s.rows.filter((r) => r !== row);
  };

  const groups: Omit<LineGroup, "lines">[] = [];
  const entries: Entry[] = [];
  const text = (e: Omit<Entry, "kind" | "can_rate" | "required"> & Partial<Pick<Entry, "required" | "can_rate">>) =>
    entries.push({ kind: "text", can_rate: true, required: false, ...e });

  /** A section that is one paragraph. */
  const paragraph = (group: string, key: string, label: string, heading: string, max: number, required: boolean, skip?: RegExp) => {
    const mine = (r: Row) => Boolean(r.text.trim()) && !skip?.test(r.text);
    text({
      group, key, label, max, required,
      value: (find(heading)?.rows ?? []).filter(mine).map((r) => r.text.trim()).join(" "),
      set: (value) => {
        const s = need(heading);
        s.rows = [...(value ? [{ text: value }] : []), ...s.rows.filter((r) => !mine(r))];
      },
    });
  };
  /** A section that is a list, one line for each item. */
  const items = (group: string, key: string, label: string, heading: string, max: number) => {
    const bullets = (find(heading)?.rows ?? []).filter((r) => r.text.startsWith("- "));
    bullets.forEach((row, i) => text({
      group, key: `${key}.${i}`, label: bullets.length > 1 ? `${label} ${i + 1}` : label, max,
      value: row.text.slice(2),
      set: (value) => { if (value) row.text = `- ${value}`; else drop(heading, row); },
    }));
    const add = (value: string) => {
      const s = need(heading);
      const last = s.rows.reduce((at, r, i) => (r.text.startsWith("- ") ? i : at), -1);
      s.rows.splice(last + 1, 0, { text: `- ${value}` });
    };
    text({ group, key: `${key}.new`, label, max, value: "", set: add });
    groups.find((g) => g.id === group)!.add = { key: `${key}.new`, label: `Add: ${label.toLowerCase()}`, max };
  };

  const ours = Boolean(find(HEADINGS.characters));
  groups.push({ id: "show", label: "The show" });
  text({ group: "show", key: "title", label: "Name", value: next.title, max: 80, required: true, can_rate: false, set: (v) => { next.title = v; } });
  text({ group: "show", key: "tagline", label: "One line about it", value: next.tagline, max: 200, required: true, can_rate: false, set: (v) => { next.tagline = v; } });
  if (ours) {
    paragraph("show", "about", "What it's about", HEADINGS.about, 1000, true);
    paragraph("show", "target", "What it covers, and what it leaves out", HEADINGS.target, 320, true);
    paragraph("show", "listener", "Who it's for", HEADINGS.listener, 160, false);
  }
  entries.push({
    group: "show", key: "minutes", label: "Episode length, in minutes", kind: "number", value: String(next.target_minutes), required: true, can_rate: false,
    set: (v) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < MIN_MINUTES || n > MAX_MINUTES) throw new Error(`Pick a whole number from ${MIN_MINUTES} to ${MAX_MINUTES}.`);
      next.target_minutes = n;
    },
  });
  if (next.genres.length < 2) {
    entries.push({
      group: "show", key: "genre", label: "Genre", kind: "choice", value: next.genres[0] ?? "", required: false, can_rate: false,
      choices: Object.entries(GENRE_LABELS).map(([value, label]) => ({ value, label })),
      set: (v) => { next.genres = v ? [v] : []; },
    });
  }

  if (ours) {
    groups.push({ id: "sound", label: "How it sounds" });
    paragraph("sound", "sound", "The feel", HEADINGS.style, 200, false, /^Language:/);
    entries.push({
      group: "sound", key: "language", label: "Language", kind: "choice", choices: LANGUAGES, required: true, can_rate: false,
      value: find(HEADINGS.style)?.rows.some((r) => r.text === SWEARING_ROW) ? "swearing" : "clean",
      set: (v) => {
        const s = need(HEADINGS.style);
        s.rows = [...s.rows.filter((r) => r.text.trim() && !/^Language:/.test(r.text)), { text: v === "swearing" ? SWEARING_ROW : CLEAN_ROW }];
        next.explicit = v === "swearing";
      },
    });
  }

  /** The sample talk was written for the hosts as they were. */
  const dropSample = () => {
    const s = find(HEADINGS.between);
    if (s) s.rows = s.rows.filter((r) => r.text.startsWith("- "));
  };
  const rename = (i: number, from: string, to: string) => {
    next.hosts[i].name = to;
    for (const s of doc) {
      if (s.heading === HEADINGS.about || s.heading === HEADINGS.owner) continue;
      for (const r of s.rows) r.text = r.text.replace(word(from), () => to);
    }
  };

  next.hosts.forEach((host, i) => {
    const group = `host.${i}`;
    groups.push({ id: group, label: host.name });
    text({
      group, key: `${group}.name`, label: "Name", value: host.name, max: 30, required: true, can_rate: false,
      set: (v) => {
        if (!NAME.test(v)) throw new Error("Use letters and numbers only in a host's name.");
        if (next.hosts.some((h, n) => n !== i && h.name.toLowerCase() === v.toLowerCase())) throw new Error("Two hosts can't have the same name.");
        rename(i, host.name, v);
      },
    });
    const free = [...CASTING_VOICES, ...(kokoro ? KOKORO_VOICES : []), ...(machines ? POCKET_VOICES : [])].map((v) => ({ value: v.id, label: creditedLabel({ id: v.id, label: voiceLabel(v.id) }) }));
    const known = !host.voice || free.some((v) => sameVoice(v.value, host.voice));
    entries.push({
      group, key: `${group}.voice`, label: "Voice", kind: "choice", value: host.voice, required: true, can_rate: false,
      // A voice picked in Edit show (paid, or their own) stays on the list.
      choices: known ? free : [{ value: host.voice, label: VOICE_CATALOG.some((v) => sameVoice(v.id, host.voice)) ? creditedLabel({ id: host.voice, label: voiceLabel(host.voice) }) : "The voice it has now" }, ...free],
      set: (v) => {
        const other = next.hosts.find((h, n) => n !== i && sameVoice(h.voice, v));
        if (other) throw new Error(`${other.name} already has that voice. Pick another one.`);
        next.hosts[i].voice = v;
      },
    });
    const s = find(HEADINGS.characters);
    const start = s ? s.rows.findIndex((r) => r.text.trim() === `### ${host.name}`) : -1;
    if (!s || start === -1) return;
    let end = s.rows.findIndex((r, n) => n > start && r.text.startsWith("### "));
    if (end === -1) end = s.rows.length;
    const title = s.rows[start];
    const block = s.rows.slice(start + 1, end).filter((r) => r.text.trim());
    const facts = [
      { key: "who", label: "Who they are", prefix: "", max: 220, required: true },
      { key: "talks", label: "How they talk", prefix: "Talks: ", max: 220, required: true },
      { key: "habit", label: "What they always do", prefix: "Always: ", max: 140, required: false },
      { key: "touchy", label: "What sets them off", prefix: "Touchy about: ", max: 140, required: false },
    ];
    const prefixed = /^(?:Talks|Always|Touchy about|Sounds like): /;
    let last = title;
    for (const f of facts) {
      const row = block.find((r) => (f.prefix ? r.text.startsWith(f.prefix) : !prefixed.test(r.text)));
      const after = last;
      if (row) last = row;
      text({
        group, key: `${group}.${f.key}`, label: f.label, max: f.max, required: f.required,
        value: row ? row.text.slice(f.prefix.length) : "",
        set: (value) => {
          if (f.key === "who" || f.key === "talks") dropSample();
          if (!value) { if (row) drop(HEADINGS.characters, row); return; }
          if (row) row.text = f.prefix + value;
          else s.rows.splice(s.rows.indexOf(after) + 1, 0, { text: f.prefix + value });
        },
      });
    }
    block.filter((r) => r.text.startsWith("Sounds like: ")).forEach((row, n) => text({
      group, key: `${group}.says.${n}`, label: "Would say", max: 140,
      value: row.text.slice("Sounds like: ".length).replace(/^"|"$/g, ""),
      set: (value) => { if (value) row.text = `Sounds like: "${value}"`; else drop(HEADINGS.characters, row); },
    }));
  });

  if (ours) {
    const between = find(HEADINGS.between) || next.hosts.length > 1 ? HEADINGS.between : HEADINGS.listenerWith;
    groups.push({ id: "dynamic", label: between === HEADINGS.between ? "Their dynamic" : "With the listener" });
    items("dynamic", "moves", "What happens between them", between, 160);
    for (const e of entries) if (e.key.startsWith("moves.")) { const set = e.set; e.set = (v) => { dropSample(); set(v); }; }
    groups.push({ id: "shape", label: "Every episode" });
    items("shape", "shape", "Step", HEADINGS.shape, 160);
    groups.push({ id: "ideas", label: "Coming up" });
    items("ideas", "ideas", "Episode idea", HEADINGS.ideas, 140);
    groups.push({ id: "keep", label: "Stays the same" });
    items("keep", "keep", "Always true", HEADINGS.keep, 140);
    groups.push({ id: "more", label: "Facts and anything else" });
    paragraph("more", "look_up", "Facts to look up before each episode", HEADINGS.lookUp, LOOK_UP_CHARS, false);
    const owner = find(HEADINGS.owner);
    const also = owner?.rows.find((r) => r.text.startsWith("- Also: "));
    text({
      group: "more", key: "also", label: "Anything else", max: 1500, value: also ? also.text.slice("- Also: ".length) : "",
      set: (value) => {
        if (also) { if (value) also.text = `- Also: ${value}`; else drop(HEADINGS.owner, also); }
        else if (value) {
          const s = need(HEADINGS.owner);
          const at = s.rows.reduce((n, r, k) => (r.text.trim() ? k : n), -1);
          if (at === -1) s.rows.push({ text: EDITS_WIN });
          s.rows.splice(Math.max(at, 0) + 1, 0, { text: `- Also: ${value}` });
        }
      },
    });
  }
  return { next, doc, groups, entries, find, need, ours };
}

type Open = ReturnType<typeof open>;

/** How a like or dislike is written for the writer. The label and the value
 * together find it again, so nothing else has to be stored. */
const hostName = (o: Open, e: Entry) => (e.group.startsWith("host.") ? `${o.next.hosts[Number(e.group.slice(5))].name}, ` : "");
const feelingText = (o: Open, e: Entry, value: string) => `${hostName(o, e)}${e.label.replace(/ \d+$/, "").toLowerCase()}: ${value}`;

function feelingOf(o: Open, e: Entry): Feeling | null {
  const said = feelingText(o, e, e.value);
  const rows = o.find(HEADINGS.feelings)?.rows ?? [];
  if (rows.some((r) => r.text === `- Likes ${said}`)) return "like";
  return rows.some((r) => r.text === `- Dislikes ${said}`) ? "dislike" : null;
}

function setFeeling(o: Open, e: Entry, value: string, feeling: Feeling | null): void {
  const said = feelingText(o, e, value);
  const s = o.need(HEADINGS.feelings);
  s.rows = s.rows.filter((r) => r.text.trim() && r.text !== FEELINGS_RULE && r.text !== `- Likes ${said}` && r.text !== `- Dislikes ${said}`);
  if (feeling) s.rows.push({ text: `- ${feeling === "like" ? "Likes" : "Dislikes"} ${said}` });
  if (s.rows.length) s.rows.unshift({ text: FEELINGS_RULE });
}

/** The page: every line in its group, in the order to show them. `kokoro`: its
 * voices can be picked too (lib/kokoro.ts). `machines`: so can the ones NEON's
 * own machines read (lib/machine-jobs.ts). */
export function readLines(spec: ShowSpec, kokoro = false, machines = false): LineGroup[] {
  const o = open(spec, kokoro, machines);
  return o.groups.map((g) => ({
    ...g,
    lines: o.entries
      .filter((e) => e.group === g.id && !e.key.endsWith(".new"))
      .map(({ group: _group, set: _set, ...e }) => ({ ...e, feeling: null as Feeling | null }))
      .map((e) => ({ ...e, feeling: e.can_rate && e.value ? feelingOf(o, o.entries.find((x) => x.key === e.key)!) : null })),
  }));
}

function checked(e: Entry, raw: string): string {
  if (e.kind === "choice") {
    if (!e.choices!.some((c) => c.value === raw)) throw new Error("Pick one from the list.");
    return raw;
  }
  // Typing nothing useful isn't an edit, except to clear a line that can be empty.
  if (raw.length > (e.max ?? 20) + 200) throw new Error(`That's too long. Keep it under ${e.max} characters.`);
  const value = line(raw, e.max ?? 20);
  if (!value && e.required) throw new Error(`${e.label} can't be empty.`);
  if (!value && e.key.endsWith(".new")) throw new Error("Type something to add first.");
  if (value && e.key === "about" && isShrug(value)) throw new Error("Tell us what the show is about. A few words is enough.");
  return value;
}

/** The setup with these lines changed. All of them or none: a bad one throws a
 * LineError that says which line and why, in words for the page. */
export function changeLines(spec: ShowSpec, changes: LineChange[], kokoro = false, machines = false): ShowSpec {
  const o = open(spec, kokoro, machines);
  let edited = false;
  for (const c of changes) {
    const e = o.entries.find((x) => x.key === c.key);
    if (!e) throw new LineError("That line isn't there anymore. Reload to see the latest.", c.key, "unknown");
    const isNew = c.key.endsWith(".new");
    if (!isNew && c.was !== undefined && c.was !== e.value) throw new LineError("That line was changed somewhere else. Reload to see the latest.", c.key, "changed");
    // Items move up when one is removed, so an item has to say which it was.
    if (!isNew && c.was === undefined && /\.\d+$/.test(c.key)) throw new LineError("Reload to see the latest, then try again.", c.key, "changed");
    let value = e.value;
    if (c.value !== undefined) {
      try {
        value = checked(e, c.value);
        if (value !== e.value || isNew) {
          if (e.can_rate && e.value) setFeeling(o, e, e.value, null);
          e.set(value);
          if (!["title", "tagline", "about", "also", "minutes", "genre", "language"].includes(e.key) && !e.key.endsWith(".voice")) edited = true;
        }
      } catch (err) {
        throw new LineError(err instanceof Error ? err.message : String(err), c.key, "value");
      }
    }
    if (c.feeling !== undefined) {
      if (!e.can_rate || !value) throw new LineError("That line can be changed, but not liked or disliked.", c.key, "value");
      setFeeling(o, e, value, c.feeling);
    }
  }
  if (NEEDS_FACTS.includes(o.next.genres[0]) && o.ours && !o.find(HEADINGS.lookUp)?.rows.some((r) => r.text.trim())) {
    const key = changes.some((c) => c.key === "genre") ? "genre" : "look_up";
    if (changes.some((c) => c.key === key)) throw new LineError(`${GENRE_LABELS[o.next.genres[0]]} shows need facts to look up before each episode. Fill that in too, or pick another genre.`, key, "value");
  }
  if (edited) {
    for (const r of o.find(HEADINGS.owner)?.rows ?? []) if (r.text === OWNER_WINS) r.text = EDITS_WIN;
  }
  o.next.body = print(o.doc);
  return o.next;
}
