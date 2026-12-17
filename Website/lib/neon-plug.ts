// The NEON plug: every episode of every show opens and closes with it
// (jimmy, Dec 17: "hardcode the plug into every show we create, it has to be
// automatic. No exceptions"). It is added in code after the writer is done,
// so no show setting, style guide or model can leave it out.

export interface PlugShow {
  title: string;
  hosts?: { name: string; voice?: string }[] | null;
}

export function plugOpenLine(showTitle: string): string {
  return `This is ${cleanTitle(showTitle)} on NEON, the Needlessly Engineered Online Network.`;
}

export function plugCloseLine(showTitle: string): string {
  return `This has been ${cleanTitle(showTitle)} on NEON, the Needlessly Engineered Online Network.`;
}

// For the writer: the plug is added for it, so it must not write its own.
// lib/claude.ts carries the same line (its tests load it with no imports).
export const PLUG_WRITER_RULE =
  "- NEON adds the network open and close lines to every episode automatically. Don't write them yourself: don't mention NEON or the Needlessly Engineered Online Network, and don't open with \"This is [show] on...\" or end with \"This has been [show]...\". Start right in with the episode's own intro and end on its own last line.";

function cleanTitle(title: string): string {
  return (title || "").replace(/\s+/g, " ").trim() || "this show";
}

function hostNames(show: PlugShow): string[] {
  return (show.hosts || []).map((h) => (h?.name || "").trim()).filter(Boolean);
}

// Adds the open line before the script and the close line after it. With two
// or more hosts the script is "Name: line" turns, so the first host reads the
// open and the second reads the close. Safe to run twice: a script that
// already carries the plug is returned unchanged.
export function withNeonPlug(script: string, show: PlugShow): string {
  const body = (script || "").trim();
  const open = plugOpenLine(show.title);
  const close = plugCloseLine(show.title);
  const names = hostNames(show);
  const multi = names.length > 1;
  const openLine = multi ? `${names[0]}: ${open}` : open;
  const closeLine = multi ? `${names[1]}: ${close}` : close;

  const hasOpen = body.startsWith(openLine);
  const hasClose = body.endsWith(closeLine);
  const sep = multi ? "\n" : "\n\n";
  return [hasOpen ? null : openLine, body || null, hasClose ? null : closeLine]
    .filter((part): part is string => Boolean(part))
    .join(sep);
}
