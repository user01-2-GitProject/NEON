import { type Sql } from "./db";

export function accountDeletionBlock(role: string, tokenLabel: string | null): { status: 403 | 409; error: string } | null {
  if (tokenLabel?.startsWith("agent:")) {
    return { status: 403, error: "An app key can't delete the account. Sign in on the website to do it." };
  }
  return role === "owner" ? { status: 409, error: "Owners need to hand off or delete their shows before deleting the account." } : null;
}

// NEON keeps the shows: they lose their owner, like the network's own feeds,
// and stop making new episodes until NEON picks them up. Episodes and
// the shows' cloned voices stay too (jimmy, 2026-12-22); someone can remove a
// cloned voice themselves before they go. A voice they donated goes with them:
// the route takes it back first (takeBackAll in lib/voice-donation.ts).
export async function deleteAccount(db: Sql, userId: string, email: string): Promise<void> {
  await db.transaction((tx) => [
    tx`delete from subscriptions where subscriber_email = ${email}`,
    tx`delete from email_list where email = ${email.toLowerCase()}`,
    tx`delete from email_login_codes where email = ${email}`,
    tx`delete from app_settings where key in (
      ${"fish_api_key:" + userId}, ${"voice_openai:" + userId},
      ${"voice_assemblyai:" + userId}, ${"voice_elevenlabs:" + userId}, ${"my_voices:" + userId})`,
    // An episode under way was theirs to make: without them it would go on at NEON's cost.
    tx`update runs set status = 'cancelled', error = 'Cancelled', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where (status in ('queued', 'running') or (status = 'failed' and tts_provider = 'queued')
          -- Written, and not read out yet.
          or (status = 'done' and exists (select 1 from episodes e where e.id = runs.episode_id and e.status = 'draft' and e.audio_url is null)))
        and show_id in (select id from shows where user_id = ${userId})`,
    // Must come before the user goes: shows.user_id cascades.
    tx`update shows set user_id = null, cadence = 'manual', next_run_at = null where user_id = ${userId}`,
    tx`delete from users where id = ${userId}`,
  ]);
}
