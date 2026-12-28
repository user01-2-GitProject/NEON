// Checks a written script before it's turned into audio, so problems are
// caught by the app instead of by someone reading every script.
// Pure: no I/O. Used by generateEpisode and the tests.

export type ScriptIssueKind =
  | "repeat"
  | "placeholder"
  | "markup"
  | "too-short"
  | "too-long"
  | "cut-off"
  | "behind-the-scenes"
  | "wrong-date";

export interface ScriptIssue {
  kind: ScriptIssueKind;
  // Plain words for the show owner and for the rewrite request.
  message: string;
}

import { PLUG_SECONDS, WORDS_PER_MINUTE, episodeWords } from "@/lib/script-length";

function words(text: string): string[] {
  return text.trim().split(/\s+/).filter(Boolean);
}

function sentencesOf(script: string): string[] {
  return script
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, "").replace(/\s+/g, " ").trim();

// The same long sentence twice is how a stuck or looping script shows up.
function repeatedSentences(script: string): string[] {
  const seen = new Map<string, number>();
  const repeats: string[] = [];
  for (const sentence of sentencesOf(script)) {
    if (words(sentence).length < 8) continue;
    const key = norm(sentence);
    const count = (seen.get(key) ?? 0) + 1;
    seen.set(key, count);
    if (count === 2) repeats.push(sentence);
  }
  return repeats;
}

const PLACEHOLDER = /\[(insert|name|date|todo|tbd|link|source)[^\]]*\]|\b(TODO|TBD|lorem ipsum)\b|\{\{[^}]*\}\}|<[A-Z_]{3,}>/i;
const MARKUP: { re: RegExp; what: string }[] = [
  { re: /^#{1,6}\s/m, what: "headings" },
  { re: /\*\*[^*]+\*\*/, what: "bold markers" },
  { re: /^\s*[-*•]\s+\S/m, what: "bullet points" },
  { re: /\[(music|pause|sfx|sound|intro|outro|laughs?|beat)[^\]]*\]|\((music|pause|sfx|sound effect|laughs?|beat)[^)]*\)/i, what: "stage directions" },
  { re: /^\s*(host|narrator|speaker \d|announcer)\s*:/im, what: "speaker labels" },
  { re: /https?:\/\/\S+/i, what: "web addresses" },
];

// The host reading the show's setup out loud ("the only rule on this show
// is...", "as instructed") instead of just following it.
const BEHIND_THE_SCENES =
  /\b(?:the|our) (?:only |one |main |first |golden )?rules? (?:of|on|for|in) (?:the|this|our) (?:show|podcast|program|episode)\b|\b(?:the|my|our) style guide\b|\bas (?:instructed|directed|requested in the brief)\b|\b(?:per|according to) (?:the|my) (?:brief|instructions|show notes)\b|\bI(?:'m| am) (?:an AI|a language model|instructed|told to)\b|\bthe (?:briefing|source material|sources provided)(?: docs?)? (?:names|says|notes|mentions|provides|gives|lists|includes|shows|does not|doesn't|did not|didn't)\b|\bthe source material\b/i;

// Years as a script spells them: "2024", "twenty twenty-four",
// "two thousand and twenty-four", "twenty fifteen".
const TEENS: Record<string, number> = {
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
};
const UNITS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const SPOKEN_YEAR =
  /\b(?:twenty|two thousand(?: and)?)[ -](ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty)(?:[ -](one|two|three|four|five|six|seven|eight|nine))?\b/gi;

export function yearsIn(text: string): number[] {
  const years: number[] = [];
  for (const m of text.matchAll(/\b(19\d{2}|20\d{2})\b/g)) years.push(Number(m[1]));
  for (const m of text.matchAll(SPOKEN_YEAR)) {
    const tens = TEENS[m[1].toLowerCase()];
    const unit = m[2] ? UNITS[m[2].toLowerCase()] ?? 0 : 0;
    if (tens >= 20 || !m[2]) years.push(2000 + tens + unit);
  }
  return years;
}

const OPENING_WORDS = 80;

export interface DateCheck {
  /** The day the episode airs, YYYY-MM-DD. */
  airDate: string;
  /** Only shows about now are checked: a history show names old years. */
  currentShow: boolean;
}

// A show about now that opens on another year was dated from the model's
// memory, not from today.
function wrongDate(script: string, check?: DateCheck): ScriptIssue | null {
  if (!check?.currentShow || !/^\d{4}-\d{2}-\d{2}$/.test(check.airDate)) return null;
  const year = Number(check.airDate.slice(0, 4));
  const opening = words(script).slice(0, OPENING_WORDS).join(" ");
  const other = yearsIn(opening).find((y) => y !== year);
  if (other === undefined) return null;
  return {
    kind: "wrong-date",
    message: `The opening gives the year as ${other}, but this episode airs in ${year}. Use today's date and only current facts.`,
  };
}

export function checkScript(script: string, targetMinutes: number, dateCheck?: DateCheck, pace = WORDS_PER_MINUTE): ScriptIssue[] {
  const issues: ScriptIssue[] = [];
  const text = script.trim();
  const wordCount = words(text).length;
  const { target } = episodeWords(targetMinutes, pace);
  const minutes = Math.max(1, Math.round(wordCount / pace + PLUG_SECONDS / 60));

  const repeats = repeatedSentences(text);
  if (repeats.length) {
    const first = repeats[0].length > 80 ? `${repeats[0].slice(0, 77)}…` : repeats[0];
    issues.push({
      kind: "repeat",
      message: `The script repeats itself (${repeats.length} sentence${repeats.length === 1 ? "" : "s"} appear twice, e.g. "${first}").`,
    });
  }

  const placeholder = PLACEHOLDER.exec(text);
  if (placeholder) {
    issues.push({ kind: "placeholder", message: `The script has a fill-in-the-blank left in it: "${placeholder[0]}".` });
  }

  const found = MARKUP.filter((m) => m.re.test(text)).map((m) => m.what);
  if (found.length) {
    issues.push({ kind: "markup", message: `The script has things the voice would read out loud: ${found.join(", ")}.` });
  }

  const meta = BEHIND_THE_SCENES.exec(text);
  if (meta) {
    issues.push({
      kind: "behind-the-scenes",
      message: `The host reads the show's setup out loud ("${meta[0]}") instead of just following it.`,
    });
  }

  if (wordCount < target * 0.8) {
    issues.push({
      kind: "too-short",
      message: `The script is shorter than asked (about ${minutes} of ${targetMinutes} minutes).`,
    });
  } else if (wordCount > target * 1.6) {
    issues.push({
      kind: "too-long",
      message: `The script is much longer than asked (about ${minutes} of ${targetMinutes} minutes).`,
    });
  }

  const dated = wrongDate(text, dateCheck);
  if (dated) issues.push(dated);

  if (text && !/[.!?…"'”’)]$/.test(text)) {
    issues.push({ kind: "cut-off", message: "The script stops mid-sentence." });
  }

  return issues;
}

// Issues worth one rewrite. Length alone isn't: a short script was already asked
// for again (lib/claude.ts atLength), so its facts ran out.
export function needsRewrite(issues: ScriptIssue[]): boolean {
  return issues.some((i) => i.kind !== "too-short" && i.kind !== "too-long");
}

// Added to the writer's request when a first draft failed the checks.
export function rewriteNotes(issues: ScriptIssue[]): string {
  return [
    "A first draft of this episode failed these checks. Write a fresh script that fixes them:",
    ...issues.map((i) => `- ${i.message}`),
  ].join("\n");
}
