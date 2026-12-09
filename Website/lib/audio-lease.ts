import { sql } from "@/lib/db";

// A short "the server is making this episode's audio" marker. While it is
// fresh, POST /api/episodes/[id]/audio from a browser or the app answers
// "not done yet" instead of voicing a chunk itself, so a page that is still
// polling can't pay for the same chunk twice. It reuses app_settings (no new
// table) and expires on its own: if the server job dies, a page that is still
// open takes over after LEASE_SECONDS, as before.

export const AUDIO_LEASE_SECONDS = 90;

const leaseKey = (runId: string) => `audio_lease:${runId}`;

export async function renewAudioLease(runId: string): Promise<void> {
  await sql`
    insert into app_settings (key, value, updated_at)
    values (${leaseKey(runId)}, 'server', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = 'server', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
  `;
  // Old leases are cleared as we go so the table stays small.
  await sql`delete from app_settings where key like 'audio_lease:%' and updated_at < strftime('%Y-%m-%dT%H:%M:%fZ','now','-1 days')`;
}

export async function audioLeaseActive(runId: string): Promise<boolean> {
  const rows = (await sql`
    select 1 as ok from app_settings
    where key = ${leaseKey(runId)}
      and updated_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`-${AUDIO_LEASE_SECONDS} seconds`})
  `) as { ok: number }[];
  return Boolean(rows[0]);
}

export async function clearAudioLease(runId: string): Promise<void> {
  await sql`delete from app_settings where key = ${leaseKey(runId)}`;
}
