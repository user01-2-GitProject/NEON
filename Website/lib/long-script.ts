// Long scripts are written in parts. One answer from a model can't hold an
// hour of speech: it runs out of room or time and stops mid-sentence. Well
// before that it comes back shorter than asked, so a part is about as many
// words as a model reliably writes in one go.
//
// An outline first shares the material out, so no two parts cover the same
// thing. The parts are then written at the same time and joined into one
// script, which every check reads whole. Only the first part opens the episode
// and only the last one closes it. Pure: lib/claude.ts makes the calls.

import { episodeWords, partWords, WORD_TOLERANCE, wordCount } from "@/lib/script-length";

/** Scripts up to this many words are written in one go. */
export const LONG_WORDS = 2000;
const PART_WORDS = 1500;

export function partCount(targetMinutes: number, pace?: number): number {
  const { target } = episodeWords(targetMinutes, pace);
  return target > LONG_WORDS ? Math.ceil(target / PART_WORDS) : 1;
}

export interface Outline {
  title: string;
  show_notes: string;
  /** What each part covers, in order. */
  parts: string[];
}

export function parseOutline(obj: Record<string, unknown>, count: number): Outline {
  const parts = (Array.isArray(obj.parts) ? obj.parts : []).map((p) => (typeof p === "string" ? p : JSON.stringify(p)).trim()).filter(Boolean);
  if (parts.length !== count) throw new Error(`The episode outline has ${parts.length} parts instead of ${count}.`);
  return { title: String(obj.title || "Untitled episode"), show_notes: String(obj.show_notes || ""), parts };
}

export function outlineRequest(count: number, targetMinutes: number, pace?: number): string {
  return [
    `This episode is too long to write in one go. Don't write the script yet: plan it as ${count} parts of about ${partWords(targetMinutes, count, pace).target} words each, which will be written separately and joined into one continuous episode.`,
    "For each part say which stories, facts, figures and quotes from the source material it covers, in order, and the point it ends on. Share out everything the source material has, so that every part has enough to fill it, and put every story and fact in one part only. The parts must flow into each other as one conversation.",
    `Return ONLY a JSON object with exactly these keys: title (string), show_notes (string), parts (array of exactly ${count} strings).`,
    "Do not wrap it in markdown fences. Do not add any other keys or commentary.",
  ].join("\n");
}

const ordinal = (i: number, count: number) => `part ${i + 1} of ${count}`;

/** The opening and closing rule for one part. */
export function edgeRule(i: number, count: number): string {
  const open = i === 0
    ? "Open with a brief intro to this episode."
    : "The episode is already under way: start straight in on this part's first topic. No greeting, no welcome, no introductions, no recap.";
  const close = i === count - 1
    ? "Close with a short outro."
    : "The episode carries on after this part: end on its last point. No sign-off, no thanks, no summary, no teaser for a later part, and don't start on anything the outline gives a later part.";
  return `- You are writing ${ordinal(i, count)} of one continuous episode. ${open} ${close} Never mention parts.`;
}

/** The length rule for the writer. `lookedUp`: the script may only hold facts
 * from its sources, so it reaches its length by using all of them. */
export function lengthRule(what: string, w: { target: number; min: number; max: number }, lookedUp: boolean): string {
  if (!lookedUp) return `- Length: ${what} about ${w.target} words in the script field. Stay between ${w.min} and ${w.max} words; count them before you answer.`;
  return `- Length: ${what} about ${w.target} words in the script field, and never more than ${w.max}. Get there with the source material: before you leave a story, tell who, what, when, where, why and how, how it came to this, the numbers, what each person said and what happens next, as far as the source material gives them. Stop short only when it has no more facts. Never pad and never make anything up.`;
}

/** Shorter than this share of the words asked for, a script is asked again. */
const SHORT = 0.9;

export const isShort = (script: string, target: number) => wordCount(script) < target * SHORT;

/** Longer than this share of the words asked for, a script is asked again: on
 * Dec 28, 5W Global ran 27 minutes in a 20-minute slot. */
const LONG = 1.2;

export const isLong = (script: string, target: number) => wordCount(script) > target * LONG;

/** Asks again for a script that is far off its length, whichever way. */
export const lengthRequest = (script: string, target: number, what: string, lookedUp: boolean): string =>
  isLong(script, target) ? shorterRequest(script, target, what) : longerRequest(script, target, what, lookedUp);

function shorterRequest(script: string, target: number, what: string): string {
  return [
    `Your last try at ${what} is ${wordCount(script)} words long and must be about ${target}. HERE IT IS:`,
    "---",
    script,
    "---",
    `Write ${what} again at the right length. Leave out the least important details, or a whole smaller story, and keep the rest exactly as true as it is: same facts, names, figures and quotes. Never add anything. If you leave a story out, fix any line that counts or announces it.`,
    ...SCRIPT_ONLY,
  ].join("\n");
}

/** Asks for a script that came back too short again, with what it left out. */
export function longerRequest(script: string, target: number, what: string, lookedUp: boolean): string {
  return [
    `Your last try at ${what} is ${wordCount(script)} words long and should be about ${target}. HERE IT IS:`,
    "---",
    script,
    "---",
    `Write ${what} again at the right length. Keep what is there, and work in what it left out: ${lookedUp
      ? "the facts, names, figures, quotes, background and next steps in the source material that it skipped. Every added sentence needs its fact in the source material."
      : "more of the story, with details, examples and background you are certain of."}`,
    "Never repeat a point, add filler or remarks about how important something is, or make anything up. A shorter script is better than that.",
    `If there is nothing true left to add, answer {"script":"UNCHANGED"}.`,
    ...SCRIPT_ONLY,
  ].join("\n");
}

/** A script with fewer lines than this is cut by the sentence. */
const MIN_LINES = 12;
/** The opening and the ending always stay. */
const EDGE_UNITS = 2;

/** The pieces of a script that can be left out. Joined, they are the script. */
const units = (script: string): string[] => {
  const lines = script.split(/(?<=\n)/);
  return lines.filter((l) => l.trim()).length >= MIN_LINES ? lines : script.split(/(?<=[.!?]["”']?\s+)(?=\S)/);
};

/** Asks which lines to leave out of a script that is still too long after it
 * was written again. Only their numbers come back, so nothing gets reworded. */
export function cutRequest(script: string, target: number): string {
  return [
    `This finished podcast script is ${wordCount(script)} words long and must be about ${target}, so about ${wordCount(script) - target} words have to go. THE SCRIPT, with its lines numbered:`,
    "---",
    ...units(script).map((u, i) => `${i + 1}. ${u.trim()}`),
    "---",
    "Pick what to leave out: whole exchanges or side points that nobody will miss, the least important first. What stays is read exactly as it is, so it must still make sense: never cut a question and keep its answer, or cut something a later line refers back to. Cut from every topic rather than dropping one that the opening or the ending names.",
    'Return ONLY a JSON object with exactly one key: cuts, an array of [first line, last line] pairs, such as {"cuts":[[12,15],[40,41]]}. Together they should add up to the words that have to go.',
  ].join("\n");
}

/** The script without those lines. Cuts are taken in the order given, until it
 * fits; one that would make it too short, or touch the opening or the ending,
 * is skipped. */
export function withoutLines(script: string, target: number, cuts: unknown): string {
  const all = units(script);
  const gone = new Set<number>();
  const kept = () => all.filter((_, i) => !gone.has(i)).join("").trim();
  for (const cut of Array.isArray(cuts) ? cuts : []) {
    if (wordCount(kept()) <= target * (1 + WORD_TOLERANCE)) break;
    const [from, to] = Array.isArray(cut) ? cut.map(Number) : [];
    if (!Number.isInteger(from) || !Number.isInteger(to) || from > to || from <= EDGE_UNITS || to > all.length - EDGE_UNITS) continue;
    const added = Array.from({ length: to - from + 1 }, (_, n) => from - 1 + n).filter((i) => !gone.has(i));
    added.forEach((i) => gone.add(i));
    if (isShort(kept(), target)) added.forEach((i) => gone.delete(i));
  }
  return kept();
}

const SCRIPT_ONLY = [
  "Return ONLY a JSON object with exactly one string key: script.",
  "Do not wrap it in markdown fences. Do not add any other keys or commentary.",
];

export function partRequest(outline: Outline, i: number): string {
  const count = outline.parts.length;
  return [
    `EPISODE TITLE: ${outline.title}`,
    "OUTLINE OF THE WHOLE EPISODE:",
    ...outline.parts.map((p, n) => `${n + 1}. ${p}`),
    "",
    `Write ${ordinal(i, count)} only. The other parts are written separately, so leave everything the outline gives them to them.`,
    ...SCRIPT_ONLY,
  ].join("\n");
}

/** Cuts a finished script back into parts, between lines or sentences. */
export function splitScript(script: string, count: number): string[] {
  const units = script.includes("\n")
    ? script.split(/(?<=\n)/)
    : script.split(/(?<=[.!?]["”']?\s)/);
  const parts: string[] = [];
  let current = "";
  let done = 0;
  for (const unit of units) {
    current += unit;
    if (parts.length < count - 1 && done + current.length >= (script.length * (parts.length + 1)) / count) {
      done += current.length;
      parts.push(current.trim());
      current = "";
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Asks for one part again with only the noted problems fixed. */
export function fixRequest(parts: string[], i: number, notes: string): string {
  return [
    "A finished draft of this episode failed its review. THE WHOLE DRAFT, for reference:",
    ...parts.map((p, n) => `--- PART ${n + 1} ---\n${p}`),
    "--- END OF DRAFT ---",
    "",
    "PROBLEMS FOUND:",
    notes,
    "",
    `Fix the problems that are in ${ordinal(i, parts.length)}, and only those; the other parts are fixed separately. If something is said twice, the first time stays and the later one goes. Keep everything else in this part word for word.`,
    `If none of the problems are in this part, answer {"script":"UNCHANGED"}. Otherwise put all of part ${i + 1} in the script field, not only the changed lines.`,
    ...SCRIPT_ONLY,
  ].join("\n");
}

export const isUnchanged = (script: string) => /^\W*unchanged\W*$/i.test(script);

/** Asks for the title and notes again, for problems that are in them. */
export function fixNotesRequest(title: string, showNotes: string, notes: string): string {
  return [
    "The title and show notes below belong to an episode whose draft failed its review.",
    `TITLE: ${title}`,
    `SHOW NOTES:\n${showNotes}`,
    "",
    "PROBLEMS FOUND:",
    notes,
    "",
    "Fix the title and show notes where these problems touch them, including any claim the script has to drop. Keep the rest word for word.",
    "Return ONLY a JSON object with exactly these string keys: title, show_notes.",
  ].join("\n");
}

const STRAY_OPENING =
  /\b(?:welcome (?:back|to|in)\b|hello,? (?:and|everyone|everybody|listeners|again)\b|hi,? (?:everyone|everybody|there|listeners)\b|good (?:morning|afternoon|evening)\b|(?:in|on) (?:today'?s|this) (?:episode|show)\b|(?:earlier|previously|last time),? (?:we|on)\b|in (?:part (?:one|two|\d)|the (?:last|previous) (?:part|segment))\b|as (?:we|I) (?:discussed|covered|said|mentioned)\b|to recap\b|I'?m \w+,? your host\b)/i;
const STRAY_CLOSING =
  /\b(?:(?:thanks|thank you)(?: so much)?(?: again)? for (?:listening|joining|tuning|being)|that'?s (?:all|it|a wrap|our show)\b|that does it for\b|until (?:next time|then|tomorrow)|see you (?:next|tomorrow|soon|then)|signing off|good ?bye|join us (?:next|tomorrow|again)|(?:in|coming up in) the next part|(?:next|coming) up,? (?:in|we)|(?:and |that'?s |it'?s |is |are |coming up )next[.!]?$|take care,? (?:everyone|everybody)|before we (?:go|wrap)|to wrap (?:up|things))/i;

const EDGE_SENTENCES = 3;
const sentences = (text: string) => text.split(/(?<=[.!?]["”']?)\s+/).filter(Boolean);
const label = (line: string) => /^\s*[^:.!?\n]{1,40}:\s+/.exec(line)?.[0] ?? "";

/** The first or last few sentences, with where each one is. */
function edge(script: string, end: "start" | "end"): { line: number; at: number; text: string }[] {
  const all = script.split("\n").flatMap((raw, line) =>
    sentences(raw.slice(label(raw).length)).map((text, at) => ({ line, at, text })),
  );
  return end === "start" ? all.slice(0, EDGE_SENTENCES) : all.slice(-EDGE_SENTENCES);
}

function strays(script: string, i: number, count: number) {
  return [
    ...(i > 0 ? edge(script, "start").filter((s) => STRAY_OPENING.test(s.text)) : []),
    ...(i < count - 1 ? edge(script, "end").filter((s) => STRAY_CLOSING.test(s.text)) : []),
  ];
}

/** Why a middle part would sound like the episode starting or ending again. */
export function seamNotes(script: string, i: number, count: number): string | null {
  const found = strays(script, i, count);
  if (!found.length) return null;
  return [
    "Your last try broke the rule about how this part starts and ends. These lines must not be there, nor anything like them:",
    ...found.map((s) => `- "${s.text}"`),
  ].join("\n");
}

/** Takes out what a second try still left at a seam. */
export function trimSeams(script: string, i: number, count: number): string {
  const drop = new Set(strays(script, i, count).map((s) => `${s.line}:${s.at}`));
  if (!drop.size) return script;
  return script
    .split("\n")
    .flatMap((raw, line) => {
      const who = label(raw);
      const all = sentences(raw.slice(who.length));
      const kept = all.filter((_, at) => !drop.has(`${line}:${at}`));
      if (kept.length === all.length) return [raw];
      return kept.length ? [who + kept.join(" ")] : [];
    })
    .join("\n")
    .trim();
}
