// Episodes made ahead wait as status 'scheduled' until their slot. This
// statement releases every one whose slot has come. No imports: worker.ts
// runs it straight on D1 every minute, and the hourly dispatch runs it too.
export const PUBLISH_DUE_SQL = `update episodes
  set status = 'published', published_at = scheduled_for
  where status = 'scheduled' and scheduled_for is not null
    and scheduled_for <= strftime('%Y-%m-%dT%H:%M:%fZ','now')
  returning id`;
