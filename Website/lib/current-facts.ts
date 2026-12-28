// The models learned about the world up to some day in the past, and the shows
// are about today. On Dec 28, 2026 that cost 5W USA and 5W Global most of
// their tries: the writer opened real, sourced news with "This is a fictional
// scenario", a checker asked for proof that the chairman of the Joint Chiefs
// exists, and the corrector swapped New Jersey's governor for the last one it
// knew. Everyone who writes or checks a script gets the same rule here, and
// plain code catches the two mistakes that did the damage.

/** For the writer, the checkers, the Lead, the corrector and the reviewer. */
export const NEWER_THAN_YOU =
  "The source material is newer than what you learned in training. Where it names who holds an office, a job or a title, or reports an event, a law, a result or a place name you don't know or remember differently, the source material is right and your memory is out of date. Never call something wrong, impossible, unproven or fictional because you don't recognize it, and never swap a name, title or number for one you remember.";

const MADE_UP = "fictional|fictitious|speculative|hypothetical|imagined|imaginary|simulated|invented|made[- ]up";
const DISCLAIMERS = [
  new RegExp(`\\b(?:this|the following|what follows|these)\\b[^.!?\\n]{0,60}\\b(?:${MADE_UP})\\b[^.!?\\n]{0,60}\\b(?:scenarios?|news|newscast|reports?|reporting|script|broadcast|episode|briefing|simulation|events?|stories|story)\\b`, "i"),
  new RegExp(`\\b(?:events|statements|figures|names|details|stories)\\b[^.!?\\n]{0,160}\\b(?:are|were)\\s+(?:all\\s+|entirely\\s+|purely\\s+)?(?:${MADE_UP})\\b`, "i"),
  /\bnot (?:factual|actual|real|verified)(?: (?:real-world|news))? (?:reporting|news|events)\b/i,
];
/** A disclaimer stands at the start or the end. In between, the same words can
 * be the news itself: a court on invented evidence, a film. */
const EDGE_SENTENCES = 4;

/** Does a script written from looked-up sources tell listeners it is made up? */
export function saysItIsMadeUp(script: string): boolean {
  if (/\b(?:this|the next|another|a) fictional scenario\b/i.test(script)) return true;
  const sentences = script.split(/(?<=[.!?]["”’')\]]*)\s+|\n+/).filter((s) => s.trim());
  return [...sentences.slice(0, EDGE_SENTENCES), ...sentences.slice(-EDGE_SENTENCES)]
    .some((s) => DISCLAIMERS.some((d) => d.test(s)));
}

/** Names and numbers in `text` that `evidence` doesn't have. The first word of
 * a sentence has a capital anyway, so it doesn't count as a name. */
export function notInEvidence(text: string, evidence: string): string[] {
  const known = evidence.toLowerCase().replace(/’/g, "'");
  const words = [...text.replace(/’/g, "'").matchAll(/(^|[.!?:\n]["”']*\s*|\s|["“(])(\p{Lu}[\p{L}'-]{2,}|\d[\d,.]*\d|\d)/gu)]
    .filter(([, before, word]) => /^\d/.test(word) || /^(?:\s|["“(])$/.test(before))
    .map(([, , word]) => word.replace(/'s$/, ""));
  return [...new Set(words)].filter((w) => !known.includes(w.toLowerCase()));
}
