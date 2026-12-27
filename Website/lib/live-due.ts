// Scheduled lives (PLAN.md L1). Run every minute straight on D1 (worker.ts) and by the dispatch, so no
// imports: the first puts scheduled lives on air at their time, the second
// ends them when their length is up (and ends any start that was missed by
// more than its whole length).
export const LIVE_START_DUE_SQL = `update live_sessions
  set status = 'live', started_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  where status = 'scheduled' and starts_at is not null and not is_channel
    and starts_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
    and strftime('%Y-%m-%dT%H:%M:%fZ', starts_at, '+' || length_minutes || ' minutes') > strftime('%Y-%m-%dT%H:%M:%fZ','now')
  returning id`;
export const LIVE_END_DUE_SQL = `update live_sessions
  set status = 'ended', ended_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  where status in ('scheduled', 'live') and starts_at is not null and not is_channel
    and strftime('%Y-%m-%dT%H:%M:%fZ', starts_at, '+' || length_minutes || ' minutes') <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
  returning id`;
