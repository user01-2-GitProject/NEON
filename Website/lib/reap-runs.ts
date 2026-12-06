import { sql } from "@/lib/db";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export async function reapStuckRuns(db: SqlFn = sql): Promise<void> {
  await db`
    update runs set
      status = 'failed',
      error = 'Generation timed out after 10 minutes',
      finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where status = 'running' and scheduled_for is null
      and coalesce(heartbeat_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes')
  `;
}
