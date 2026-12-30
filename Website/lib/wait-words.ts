// What a page says while an episode waits for free AI
// (docs/MEMBERSHIP-CONTRACT.md, section 4). Never a time nobody can know.
export interface WaitState {
  state?: string;
  position?: number | null;
  waiting_for?: string | null;
  next_try_at?: string | null;
}

/** "Friday, 7:00 PM", where the reader is. */
export const clockTime = (iso: string | null | undefined): string =>
  iso ? new Date(iso).toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" }) : "later";

/** Null when it isn't waiting. */
export function waitWords(run: WaitState): string | null {
  if (run.state !== "waiting") return null;
  if (run.waiting_for === "tomorrow") return `Today's free AI is used up for everyone. Your episode carries on ${clockTime(run.next_try_at)}.`;
  if (run.waiting_for === "free_ai") return "The free AI is busy. Your episode tries again by itself.";
  const ahead = (run.position ?? 1) - 1;
  return ahead > 0 ? `In line: ${ahead} episode${ahead === 1 ? "" : "s"} ahead of yours.` : "Next in line.";
}
