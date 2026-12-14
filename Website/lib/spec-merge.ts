// When a show's setup is saved from a stale copy (the show was saved from
// another tab, the mobile app, or an agent's browser after this page loaded),
// the spec PUT refuses it. Most of the time the two saves touched different
// things, or the "other" save was this same person's earlier save (a double
// click, or the Back button). This works out which fields really clash, so
// the editor can merge quietly and only ask when both sides changed the same
// thing to different values. Import-free so tests and the editor share it.
import type { ShowSpec } from "@/lib/show-spec";

type Field = keyof ShowSpec;

const LABELS: Partial<Record<Field, string>> = {
  title: "the name",
  tagline: "the one-line description",
  body: "the show brief",
  hosts: "the hosts and voices",
  cadence: "the schedule",
  days: "the schedule",
  schedule_time: "the schedule",
  timezone: "the schedule",
  target_minutes: "the length",
  narration_mode: "how it's narrated",
  pronunciations: "the tricky words",
  genres: "the genre",
  image_url: "the cover",
  video_url: "the video",
};

/** Plain words for the fields that clash, without repeats. */
export function clashLabels(fields: Field[]): string[] {
  return [...new Set(fields.map((f) => LABELS[f] ?? String(f)))];
}

// Same value for this purpose: whitespace and the stored order of tricky
// words don't count, so the form's tidied copy matches the stored one.
function canon(field: Field, value: unknown): string {
  let v = value;
  if (field === "pronunciations" && Array.isArray(v)) {
    v = [...(v as { term: string; say_as: string }[])].sort((a, b) =>
      a.term === b.term ? a.say_as.localeCompare(b.say_as) : a.term.localeCompare(b.term),
    );
  }
  return JSON.stringify(v, (_k, x) => (typeof x === "string" ? x.replace(/\s+/g, " ").trim() : x));
}

export function sameField(field: Field, a: unknown, b: unknown): boolean {
  return canon(field, a) === canon(field, b);
}

export type SpecMerge = {
  /** Mine, plus every field only the other save changed. */
  merged: ShowSpec;
  /** Fields both saves changed to different values. */
  clashes: Field[];
  /** Fields taken from the other save. */
  taken: Field[];
};

/**
 * Three-way merge of a show setup.
 * base: the setup as it was loaded; mine: what this editor would save now;
 * theirs: the setup as it is saved now. mineBase (default base) is the loaded
 * setup as the editor tidies it, so a field the person never touched doesn't
 * count as changed just because the form writes it slightly differently.
 */
export function mergeSpecs(base: ShowSpec, mine: ShowSpec, theirs: ShowSpec, mineBase: ShowSpec = base): SpecMerge {
  const merged = { ...mine } as Record<Field, unknown>;
  const clashes: Field[] = [];
  const taken: Field[] = [];
  const fields = new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)]) as Set<Field>;
  for (const f of fields) {
    const theyChanged = !sameField(f, theirs[f], base[f]);
    if (!theyChanged) continue;
    const iChanged = !sameField(f, mine[f], mineBase[f]);
    if (!iChanged) {
      merged[f] = theirs[f];
      taken.push(f);
    } else if (!sameField(f, mine[f], theirs[f])) {
      clashes.push(f);
    }
  }
  return { merged: merged as unknown as ShowSpec, clashes, taken };
}
