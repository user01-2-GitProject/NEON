// Listener-facing correction flags. When the fact-check crew fails an
// episode, the episode still goes out on its slot, and the flags the crew
// upheld are stored on the episode (episodes.corrections, JSON) and shown
// beside it on the website, in the mobile app and in the RSS notes.
// Pure helpers only: no DB, no network.

import type { EpisodeCorrection } from "../../shared/api-types";
import type { FactCheck } from "@/lib/fact-check";

export type { EpisodeCorrection } from "../../shared/api-types";

// Kept in step with correctionLabel in shared/api-types.ts (the mobile app's
// copy). The website build can only import types from outside Website/.
export function correctionLabel(kind: EpisodeCorrection["kind"]): string {
  if (kind === "wrong") return "Correction";
  if (kind === "outdated") return "Out of date";
  if (kind === "unsupported") return "Not confirmed";
  return "Missing context";
}

const KINDS = ["wrong", "outdated", "unsupported", "missing-context"] as const;
/** Worst first, so a listener sees real errors before missing context. */
const ORDER: Record<EpisodeCorrection["kind"], number> = { wrong: 0, outdated: 1, unsupported: 2, "missing-context": 3 };
export const MAX_CORRECTIONS = 8;

const tidy = (text: unknown, max: number) =>
  typeof text === "string" ? text.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Strip the crew's own prefixes ("Date check: ") so the note reads plainly. */
function plainNote(message: string): string {
  return message.replace(/^Date check:\s*/i, "");
}

/** The flags from a failed council result, shaped for listeners. Duplicate
 * lines are merged and the list is capped; an empty result means "no flag". */
export function correctionsFromFactCheck(fc: Pick<FactCheck, "agent_notes"> | null | undefined): EpisodeCorrection[] {
  const seen = new Set<string>();
  const out: EpisodeCorrection[] = [];
  for (const flag of fc?.agent_notes ?? []) {
    if (!KINDS.includes(flag.kind)) continue;
    const said = tidy(flag.excerpt, 240);
    let note = tidy(plainNote(flag.message ?? ""), 400);
    if (!note) continue;
    // Some checkers repeat the line as their message; say what that means.
    if (said && note.toLowerCase().replace(/[^a-z0-9]/g, "") === said.toLowerCase().replace(/[^a-z0-9]/g, "")) {
      note = flag.kind === "missing-context"
        ? "The fact checker says this leaves out important context."
        : "The fact checker could not confirm this from the episode's sources.";
    }
    const key = `${said.toLowerCase()}|${flag.kind}`;
    if (said && seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: flag.kind, ...(said ? { said } : {}), note });
  }
  out.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  return out.slice(0, MAX_CORRECTIONS);
}

/** Read the stored column. Anything malformed reads as "no flag". */
export function parseCorrections(value: unknown): EpisodeCorrection[] | null {
  if (!value) return null;
  let parsed: unknown = value;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  const list = parsed.flatMap((raw): EpisodeCorrection[] => {
    const c = raw as Partial<EpisodeCorrection> | null;
    if (!c || !KINDS.includes(c.kind as EpisodeCorrection["kind"])) return [];
    const note = tidy(c.note, 400);
    if (!note) return [];
    const said = tidy(c.said, 240);
    return [{ kind: c.kind as EpisodeCorrection["kind"], ...(said ? { said } : {}), note }];
  });
  return list.length ? list.slice(0, MAX_CORRECTIONS) : null;
}

/** Plain text for RSS notes and other text-only places. */
export function correctionsText(list: EpisodeCorrection[] | null | undefined): string {
  if (!list?.length) return "";
  const lines = list.map((c) => {
    return `- ${correctionLabel(c.kind)}: ${c.said ? `"${c.said}" ` : ""}${c.note}`;
  });
  return `FACT CHECK FLAGS\nOur fact checker flagged parts of this episode:\n${lines.join("\n")}`;
}
