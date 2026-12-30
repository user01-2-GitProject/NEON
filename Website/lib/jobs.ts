// Long work (episode generation, NEON Live voicing) can't run in `after()` on Workers: waitUntil
// stops 30 seconds after the response. Such work goes on the JOBS queue
// instead; the queue consumer (worker.ts) replays it through /api/cron/job,
// where it may run for up to 15 minutes. Without the binding (tests, plain
// `next dev`) it falls back to after().
//
// There are two queues, called lanes, so two episodes are made at the same
// time. One queue isn't enough: Cloudflare only starts another worker for a
// queue once a message has finished, and one message can write a whole script.
// New episodes take turns between the lanes and then stay in theirs.
import { after } from "next/server";
import { currentLane } from "@/lib/audio-tools";

export type Lane = 1 | 2;

export type Job = { lane?: Lane } & (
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
  // Record the next piece of an episode (lib/clone-render.ts). `tries` counts
  // failures in a row. Without `episodeId` it starts the recording.
  // `seen` is set while it waits for another message about the same recording.
  | { kind: "audio"; runId: string; episodeId?: string; tries?: number; seen?: string }
  // "Make audio" / "Redo audio" on an episode that already has a script
  // (lib/narrate-episode.ts), so it finishes even if the page is closed.
  | { kind: "narrate"; episodeId: string; redo: boolean; tries?: number; correction?: string }
);

type QueueLike = { send(body: unknown, opts?: { delaySeconds?: number }): Promise<void> };

async function queues(): Promise<{ JOBS?: QueueLike; JOBS_2?: QueueLike }> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return env as unknown as { JOBS?: QueueLike; JOBS_2?: QueueLike };
  } catch {
    return {};
  }
}

/** The lane after the last one handed out. One statement, so two episodes
 * started at the same moment still get different lanes. */
export async function nextLane(): Promise<Lane> {
  try {
    const { sql } = await import("@/lib/db");
    const rows = (await sql`
      insert into app_settings (key, value) values ('job_lane', '1')
      on conflict (key) do update set value = case value when '1' then '2' else '1' end
      returning value
    `) as { value: string }[];
    return rows[0]?.value === "2" ? 2 : 1;
  } catch {
    return 1;
  }
}

export async function enqueueJob(job: Job, fallback: () => Promise<unknown>, delaySeconds = 0): Promise<void> {
  const { JOBS, JOBS_2 } = await queues();
  if (!JOBS) {
    after(fallback);
    return;
  }
  const lane = !JOBS_2 || job.kind === "live-channel" ? 1 : job.lane ?? currentLane() ?? (await nextLane());
  await (lane === 2 ? JOBS_2! : JOBS).send({ ...job, lane }, delaySeconds ? { delaySeconds } : undefined);
}
