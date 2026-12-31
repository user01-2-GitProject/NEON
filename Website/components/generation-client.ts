import { reportClientError } from "./report-client";

/** A refusal the server explained. `code` and the rest are in docs/MEMBERSHIP-CONTRACT.md, section 3. */
export class ApiError extends Error {
  constructor(message: string, readonly body: { code?: string; resets_at?: string; quote?: { about_cents: number; most_cents: number } }) {
    super(message);
  }
}

/** Refusals a bigger plan would solve. */
const PLAN_CODES = ["premium_plan", "premium_used", "premium_voice", "voice_used", "shows", "length"];
export const offersPlans = (e: unknown): boolean =>
  e instanceof Error && (e.message.includes("/plans") || (e instanceof ApiError && PLAN_CODES.includes(e.body.code ?? "")));

export type RunState = {
  status: string;
  error?: string | null;
  episodeId?: string | null;
  state?: string;
  position?: number | null;
  waiting_for?: "turn" | "free_ai" | "tomorrow" | null;
  next_try_at?: string | null;
};

/** What to say while an episode waits, or null when it's being made. Never a
 * wait in minutes: nobody can know it. */
export function waitingLine(run: Pick<RunState, "state" | "position" | "waiting_for" | "next_try_at">): string | null {
  if (run.state !== "waiting") return null;
  const at = run.next_try_at ? new Date(run.next_try_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
  if (run.waiting_for === "tomorrow") return `Today's free episodes are all used up. Yours carries on ${at ? `at ${at}` : "tomorrow"}.`;
  if (run.waiting_for === "free_ai") return `The free AI is busy. We'll try again${at ? ` at ${at}` : " soon"}.`;
  return !run.position || run.position <= 1 ? "You're next in line." : `You're number ${run.position} in line.`;
}

/** Why an episode didn't get made, in everyday words. */
export function plainFailure(error: string | null | undefined): string {
  if (!error) return "Something went wrong on our side.";
  if (/look things up|search came back/i.test(error)) return "NEON couldn't find the facts it needed for this episode just now.";
  if (/timed out|longer than expected/i.test(error)) return "It took too long, so NEON stopped.";
  if (/voice didn't answer/i.test(error)) return "The voice didn't answer.";
  if (/recording stopped/i.test(error)) return "The recording stopped partway.";
  if (/^cancell?ed\.?$/i.test(error)) return "It was stopped before it finished.";
  return /[.!?]$/.test(error) ? error : `${error}.`;
}

export async function readJson<T>(res: Response, context: string): Promise<T> {
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("application/json")) {
    const raw = await res.text();
    if (type.includes("application/json")) {
      let refusal: ApiError | undefined;
      try {
        const body = JSON.parse(raw) as { error?: unknown };
        if (typeof body.error === "string" && body.error) refusal = new ApiError(body.error, body as ApiError["body"]);
      } catch {}
      if (refusal) throw refusal;
    }
    reportClientError(new Error("Unexpected API response"), { context, status: res.status, contentType: type, response: raw.slice(0, 2000) });
    throw new Error("Generation didn't finish — try again");
  }
  return res.json() as Promise<T>;
}

export async function pollRun(runId: string, fetcher = fetch, delay = (ms: number) => new Promise((r) => setTimeout(r, ms)), onState?: (run: RunState) => void) {
  // Time in line doesn't count: a free episode can wait until tomorrow.
  for (let i = 0; i < 2400;) {
    const run = await readJson<RunState>(await fetcher(`/api/runs/${runId}`), "run-status");
    if (run.status !== "running") return run;
    onState?.(run);
    const waiting = run.state === "waiting";
    if (!waiting) i++;
    await delay(waiting ? 10_000 : 3000);
  }
  throw new Error("Generation is taking longer than expected. Check back in a few minutes.");
}

export async function makeEpisodeAudio(
  episodeId: string,
  runId: string,
  fetcher = fetch,
  delay = (ms: number) => new Promise((r) => setTimeout(r, ms)),
): Promise<{ held: boolean }> {
  for (let i = 0; i < 2400; i++) {
    const res = await fetcher(`/api/episodes/${episodeId}/audio`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The first ask restarts a recording that had stopped; the rest only watch.
      body: JSON.stringify(i ? { runId } : { runId, resume: true }),
    });
    const result = await readJson<{ complete: boolean; held?: boolean }>(res, "make-episode-audio");
    if (typeof result.complete !== "boolean") throw new Error("Audio generation didn't finish — try again");
    // held: the script did not pass its checks, so it was not read aloud.
    if (result.complete) return { held: result.held === true };
    await delay(3000);
  }
  throw new Error("Audio is taking longer than expected. Check back in a few minutes.");
}
