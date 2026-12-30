// Example scripts, written by hand, that show the writer what good sounds like
// (jimmy, Dec 30 2026: "the writing is where we need help").
//
// Each one is a row in app_settings ("writer_example:<id>"), so they can be
// added, swapped or switched off without a rebuild. The writer gets the one or
// two whose hosts get on most like this show's. With none saved, or when they
// can't be read, episodes are written exactly as without them.
// The form to write one in: docs/WRITER-EXAMPLES.md.

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export interface WriterExample {
  title: string;
  /** What that show is about, in a sentence. */
  about: string;
  /** One line per host: the name used in the script, then who they are. */
  hosts: { name: string; who: string }[];
  dynamic: string;
  /** What the script does well, for the writer to learn from. */
  notes: string[];
  script: string;
}

export const EXAMPLE_KEY = "writer_example:";
export const MAX_EXAMPLES = 24;
export const MIN_WORDS = 150;
export const MAX_WORDS = 600;
const PICKED = 2;

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
const flat = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max);

/** Reads the plain-text form in docs/WRITER-EXAMPLES.md and says what's wrong with it. */
export function readExample(text: string): { example: WriterExample; problems: string[] } {
  const source = text.replace(/\r\n/g, "\n");
  const start = /^script:[ \t]*$/im.exec(source);
  const head = start ? source.slice(0, start.index) : source;
  const fields: Record<string, string[]> = {};
  let field = "";
  for (const raw of head.split("\n")) {
    const row = raw.trim();
    const m = /^(title|about|hosts|dynamic|notes):\s*(.*)$/i.exec(row);
    if (m) {
      field = m[1].toLowerCase();
      fields[field] = m[2] ? [m[2]] : [];
    } else if (row && field) fields[field].push(row.replace(/^[-*]\s+/, ""));
  }
  const hosts = (fields.hosts ?? []).flatMap((row) => {
    const at = row.indexOf(",");
    const name = flat(at === -1 ? row : row.slice(0, at), 30);
    return name ? [{ name, who: at === -1 ? "" : flat(row.slice(at + 1), 220) }] : [];
  });
  const script = (start ? source.slice(start.index + start[0].length) : "")
    .split("\n").map((l) => l.trim()).filter(Boolean).join("\n");
  const example: WriterExample = {
    title: flat((fields.title ?? []).join(" "), 80),
    about: flat((fields.about ?? []).join(" "), 200),
    hosts,
    dynamic: flat((fields.dynamic ?? []).join(" "), 300),
    notes: (fields.notes ?? []).map((n) => flat(n, 200)).slice(0, 4),
    script,
  };

  const problems: string[] = [];
  for (const [key, value] of [["Title", example.title], ["About", example.about], ["Dynamic", example.dynamic]]) if (!value) problems.push(`${key}: is missing.`);
  if (!hosts.length || hosts.length > 4) problems.push("Hosts: needs one line for each host, one to four of them.");
  for (const h of hosts) if (!h.who) problems.push(`Say who ${h.name} is, after a comma.`);
  if (!start) problems.push("Script: has to be on a line of its own, with the script under it.");
  const count = words(script);
  if (start && (count < MIN_WORDS || count > MAX_WORDS)) problems.push(`The script is ${count} words. Keep it between ${MIN_WORDS} and ${MAX_WORDS}.`);
  if (hosts.length > 1) {
    const lines = script.split("\n");
    const bad = lines.find((l) => !hosts.some((h) => l.startsWith(`${h.name}: `)));
    if (script && bad) problems.push(`Every line starts with a host's name and a colon. This one doesn't: "${bad.slice(0, 60)}"`);
    for (const h of hosts) if (script && !lines.some((l) => l.startsWith(`${h.name}: `))) problems.push(`${h.name} never speaks.`);
  }
  if (/^\s*#|\*\*|\[[^\]]+\]|\((?:laughs?|pause|music|sighs?|beat)[^)]*\)/im.test(script)) problems.push("Leave out headings, bold and stage directions. The voices read every word.");
  return { example, problems };
}

const COMMON = new Set("the and for with that this they them their there from have has had who what when where which into about over under not but you your his her him she its was were are been being will would could never always every each other than then out off one two more most some any all just like host hosts show episode talks sounds".split(" "));
const keywords = (text: string): Set<string> =>
  new Set((text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.replace(/(?:ing|ers?|ed|es|s)$/, "")).filter((w) => w.length > 2));

/** The setup's parts about people and how they get on, not its subject: an
 * example teaches how to write hosts, whatever they talk about. */
function peopleIn(styleGuide: string): string {
  return styleGuide.split(/^(?=##\s)/m)
    .filter((s) => /^##\s+(?:In the owner's words|How each host talks|Between the hosts|With the listener|Voice & style)\s*$/im.test(s.split("\n")[0]))
    .join("\n");
}

/** The examples nearest to this show, best first. One voice alone and people
 * talking are different crafts, so they are never mixed. */
export function pickExamples(all: WriterExample[], styleGuide: string, hosts: number): WriterExample[] {
  const mine = keywords(peopleIn(styleGuide));
  const scored = all
    .filter((e) => (e.hosts.length > 1) === (hosts > 1))
    .map((example) => {
      const theirs = keywords([example.dynamic, ...example.hosts.map((h) => h.who), ...example.notes].join(" "));
      let shared = 0;
      for (const w of theirs) if (mine.has(w)) shared++;
      // Longer descriptions shouldn't win by length alone.
      return { example, score: shared / Math.sqrt(theirs.size || 1) + (example.hosts.length === hosts ? 0.1 : 0) };
    })
    .sort((a, b) => b.score - a.score || a.example.title.localeCompare(b.example.title));
  // Something always helps more than nothing, but the second has to fit.
  return scored.filter((s, i) => i === 0 || s.score > 0.2).slice(0, PICKED).map((s) => s.example);
}

/** How the writer is shown them, after the show's own setup. */
export function exampleRules(examples: WriterExample[]): string {
  if (!examples.length) return "";
  return [
    "HOW GOOD WRITING SOUNDS. These are pieces of other shows. Learn how the hosts are kept apart, how they get at each other and how exact it is. Never use their names, subject, jokes or lines: your show is only the one in the style guidance.",
    ...examples.map((e) => [
      `--- ANOTHER SHOW: ${e.about}`,
      `Hosts: ${e.hosts.map((h) => `${h.name}, ${h.who}`).join("; ")}`,
      `Dynamic: ${e.dynamic}`,
      ...(e.notes.length ? [`Why it works: ${e.notes.join(" ")}`] : []),
      e.script,
      "--- END",
    ].join("\n")),
  ].join("\n\n");
}

export interface SavedExample { id: string; on: boolean; text: string }

export async function savedExamples(db: SqlFn): Promise<SavedExample[]> {
  const rows = (await db`select key, value from app_settings where key like 'writer_example:%' order by key`) as { key: string; value: string | null }[];
  return rows.flatMap((r) => {
    try {
      const v = JSON.parse(r.value ?? "") as { on?: unknown; text?: unknown };
      return typeof v.text === "string" ? [{ id: r.key.slice(EXAMPLE_KEY.length), on: v.on !== false, text: v.text }] : [];
    } catch {
      return [];
    }
  });
}

export async function saveExample(db: SqlFn, e: SavedExample): Promise<void> {
  const value = JSON.stringify({ on: e.on, text: e.text });
  await db`
    insert into app_settings (key, value, updated_at)
    values (${EXAMPLE_KEY + e.id}, ${value}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = excluded.value, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  `;
}

/** What to add to the writer's instructions for this show, or "". Never throws:
 * an episode is worth more than its examples. */
export async function examplesFor(db: SqlFn, show: { style_guide?: string | null; hosts?: unknown[] | null }): Promise<string> {
  try {
    const all = (await savedExamples(db)).filter((e) => e.on).map((e) => readExample(e.text)).filter((e) => !e.problems.length);
    return exampleRules(pickExamples(all.map((e) => e.example), show.style_guide ?? "", show.hosts?.length ?? 1));
  } catch (err) {
    console.warn(`[writer-examples] ${err instanceof Error ? err.message : String(err)}`);
    return "";
  }
}
