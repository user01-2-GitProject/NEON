// "Type an idea, get a show": the idea box on the home page saves what they
// typed in this browser, so it's still there after they sign up with Google.
// /shows/new?start=idea picks it up (components/QuickShow.tsx).

import { EMPTY_SHOW_CARD, type ShowCardDraft } from "@/lib/show-card";

export const IDEA_KEY = "neon.idea.v1";
export const IDEA_START = "/shows/new?start=idea";
export const IDEA_MAX = 1000;

const LEAD_IN =
  /^(?:please|i(?:'d| would) (?:like|love)(?: to (?:hear|make|have))?|i want(?: to (?:hear|make|have))?|(?:can you )?(?:make|create|build|give)(?: me)?|(?:something|stories|episodes|everything) (?:about|on)|an?|the|my|our|daily|weekly|new|short|(?:podcast|show)s?|about|on|where|that|which|covers?|covering)\b\s*/i;
const SMALL = new Set("a an and as at but by for from in into of on or the to with vs".split(" "));
const TITLE_WORDS = 6;

/** A plain show name out of an idea: "a podcast about retro games for dads" → "Retro Games for Dads". */
export function nameFromIdea(idea: string): string {
  let text = idea.replace(/[’‘]/g, "'").replace(/\s+/g, " ").trim();
  // Lead-ins stack up ("I want a daily show about ..."), so peel them one by one.
  for (let next = text.replace(LEAD_IN, ""); next && next !== text; next = text.replace(LEAD_IN, "")) text = next;
  const words = text.split(/[.,;:!?()"]|\s[-–—]\s/)[0].trim().split(" ").filter(Boolean).slice(0, TITLE_WORDS);
  while (words.length > 1 && SMALL.has(words[words.length - 1].toLowerCase())) words.pop();
  return words
    .map((w, i) => (i > 0 && SMALL.has(w.toLowerCase()) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
    .slice(0, 80);
}

/** The idea as a show card, so it's made exactly like one filled in by hand. */
export function draftFromIdea(idea: string, title: string): ShowCardDraft {
  return { ...EMPTY_SHOW_CARD, title: title.trim(), text: { about: idea.trim().slice(0, IDEA_MAX) } };
}

/** Takes the idea along to the full card (components/ShowCard.tsx keeps its
 * draft under this key), unless they already started a show there. */
export function carryToFullForm(idea: string, title: string): void {
  const key = "neon.showcard.draft.v1";
  try {
    const started = (JSON.parse(localStorage.getItem(key) ?? "null") as { title?: string } | null)?.title;
    if (!started && title.trim()) localStorage.setItem(key, JSON.stringify(draftFromIdea(idea, title)));
  } catch {}
}

export function savedIdea(): string {
  try { return (localStorage.getItem(IDEA_KEY) ?? "").slice(0, IDEA_MAX); } catch { return ""; }
}

export function saveIdea(idea: string): void {
  try {
    if (idea.trim()) localStorage.setItem(IDEA_KEY, idea.slice(0, IDEA_MAX));
    else localStorage.removeItem(IDEA_KEY);
  } catch {}
}
