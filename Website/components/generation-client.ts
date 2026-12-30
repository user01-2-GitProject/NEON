import { reportClientError } from "./report-client";

export async function readJson<T>(res: Response, context: string): Promise<T> {
  const type = res.headers.get("content-type") || "";
  if (!res.ok || !type.includes("application/json")) {
    const raw = await res.text();
    if (type.includes("application/json")) {
      let message: string | undefined;
      try {
        const body = JSON.parse(raw) as { error?: unknown };
        if (typeof body.error === "string") message = body.error;
      } catch {}
      if (message) throw new Error(message);
    }
    reportClientError(new Error("Unexpected API response"), { context, status: res.status, contentType: type, response: raw.slice(0, 2000) });
    throw new Error("Generation didn't finish — try again");
  }
  return res.json() as Promise<T>;
}

export interface RunState { status: string; error?: string | null; episodeId?: string | null; state?: string; position?: number | null; waiting_for?: string | null; next_try_at?: string | null }

/** `seen` hears every answer, so the page can show a place in line. */
export async function pollRun(runId: string, fetcher = fetch, delay = (ms: number) => new Promise((r) => setTimeout(r, ms)), seen?: (run: RunState) => void) {
  for (let i = 0; i < 2400; i++) {
    const run = await readJson<RunState>(await fetcher(`/api/runs/${runId}`), "run-status");
    if (run.status !== "running") return run;
    seen?.(run);
    // Waiting in line can take hours, so it doesn't count toward giving up.
    if (run.state === "waiting") i--;
    await delay(run.state === "waiting" ? 15000 : 3000);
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
