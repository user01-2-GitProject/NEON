// Is anyone in line whose turn may have come, or stuck half way? Checked every
// minute by worker.ts, which can't load lib/free-queue.ts itself.
export const FREE_QUEUE_DUE_SQL = `
  select 1 as due from runs
  where resources = 'free' and queued_at is not null and (
    (status = 'queued' and coalesce(next_attempt_at, '') <= strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    or (status = 'running' and episode_id is null and coalesce(heartbeat_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now','-9 minutes'))
  )
  limit 1
`;
