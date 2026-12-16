// Long work (episode generation, NEON Live voicing) can't run in `after()` on Workers: waitUntil
// stops 30 seconds after the response. Such work goes on the JOBS queue
// instead; the queue consumer (worker.ts) replays it through /api/cron/job,
// where it may run for up to 15 minutes. Without the binding (tests, plain
// `next dev`) it falls back to after().
import { after } from "next/server";

export type Job =
  | {
      kind: "generate";
      runId: string;
      args: [showId: string, modeOverride?: string, scheduledRun?: unknown, target?: unknown, existingRunId?: string];
      // After the script is saved, also make the audio on the server, so the
      // episode finishes even if the page that asked for it is gone.
      finishAudio?: boolean;
    }
  // NEON Live: write, voice and retry channel lines (lib/live-channel-runtime.ts).
  | { kind: "live-channel"; wake: boolean; force: boolean; lease?: string }
  // Finish an episode's audio on the server. `episodeId` is set for episodes
  // read in cloned voices (lib/clone-render.ts), which record one piece per job.
  | { kind: "audio"; runId: string; episodeId?: string }
  // "Make audio" / "Redo audio" on an episode that already has a script
  // (lib/narrate-episode.ts), so it finishes even if the page is closed.
  | { kind: "narrate"; episodeId: string; redo: boolean };

type QueueLike = { send(body: unknown): Promise<void> };

async function queue(): Promise<QueueLike | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return ((env as unknown as { JOBS?: QueueLike }).JOBS) ?? null;
  } catch {
    return null;
  }
}

export async function enqueueJob(job: Job, fallback: () => Promise<unknown>): Promise<void> {
  const q = await queue();
  if (q) await q.send(job);
  else after(fallback);
}
