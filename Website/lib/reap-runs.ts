import { sql } from "@/lib/db";
import { captureServerException } from "@/sentry.server.config";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export async function reapStuckRuns(db: SqlFn = sql): Promise<void> {
  // A worker that died mid-run leaves no throw for the background funnel
  // to catch, so the reaper is the only thing that ever sees these
  // failures — report each one or a dead worker is invisible in Sentry.
  // The context stays fixed: a per-run tag value would explode Sentry tag
  // cardinality; the run id is in the log line and the runs row.
  const reaped = (await db`
    update runs set
      status = 'failed',
      error = 'Generation timed out',
      finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where status = 'running' and scheduled_for is null
      and coalesce(heartbeat_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now',
        -- Between two pieces a recording may wait its turn behind another episode.
        case when tts_provider = 'queued' then '-30 minutes' else '-10 minutes' end)
    returning id
  `) as { id: string }[];
  for (const run of reaped) {
    console.error(`[reaper] run ${run.id} timed out`);
    captureServerException(new Error("Generation timed out"), "stuck run reaped");
  }
}
