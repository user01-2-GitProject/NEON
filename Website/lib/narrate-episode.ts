import { withPlugAudio } from "@/lib/neon-plug";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { friendlyVoiceError } from "@/lib/generate";
import { applyPronunciations } from "@/lib/pronounce";
import { getStorage } from "@/lib/storage";
import { synthesize } from "@/lib/tts";
import type { Pronunciation } from "@/lib/types";
import { recordingSeconds } from "@/lib/recording-length";

// "Make audio" / "Redo audio" for an episode that already has a script. It
// runs on the server (a JOBS queue message, see lib/jobs.ts), so closing the
// page or locking the phone can't stop it half way. A short marker in
// app_settings says the server is working on it, so a second tap doesn't pay
// for the same audio twice, and keeps the reason when it fails, so the page
// can say what went wrong.
//
// Publishes, as auto narration does, unless the show uses the fact-check
// council and it has not passed this episode (the owner can still publish by
// hand).

export const NARRATE_LEASE_MINUTES = 15;
const markerKey = (episodeId: string) => `narrate_job:${episodeId}`;

export interface NarrateEpisodeRow {
  id: string;
  show_id: string;
  script: string | null;
  audio_url: string | null;
  voice_id: string | null;
  hosts: { name: string; voice: string }[] | null;
  user_id: string | null;
  hold_for_council: boolean;
}

export async function loadNarrateEpisode(id: string): Promise<NarrateEpisodeRow | null> {
  const rows = (await sql`
    select e.id, e.show_id, e.script, e.audio_url, s.voice_id, s.hosts, s.user_id,
      coalesce((
        select (coalesce(r.error, '') like 'Held %'
          or (s.fact_check_council and coalesce(r.fact_check->'council'->>'verdict', '') <> 'pass')
          -- News and sports also need the A (same rule as publishIfReady).
          or (coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
            and exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports'))))
        from runs r where r.episode_id = e.id order by r.started_at desc, r.id desc limit 1
      ), s.fact_check_council) as hold_for_council
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id}
  `) as NarrateEpisodeRow[];
  return rows[0] ?? null;
}

export type NarrateState = { state: "idle" } | { state: "running" } | { state: "failed"; error: string };

export async function narrateState(episodeId: string): Promise<NarrateState> {
  const rows = (await sql`
    select value,
      updated_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`-${NARRATE_LEASE_MINUTES} minutes`}) as fresh
    from app_settings where key = ${markerKey(episodeId)}
  `) as { value: string | null; fresh: unknown }[];
  const row = rows[0];
  if (!row) return { state: "idle" };
  if (row.value?.startsWith("failed:")) return { state: "failed", error: row.value.slice("failed:".length).trim() };
  return row.fresh === true || row.fresh === 1 ? { state: "running" } : { state: "idle" };
}

/** Claims the episode for the server. False when a fresh claim already exists. */
export async function claimNarrate(episodeId: string): Promise<boolean> {
  const claimed = (await sql`
    insert into app_settings (key, value, updated_at)
    values (${markerKey(episodeId)}, 'running', strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    on conflict (key) do update set value = 'running', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where app_settings.value like 'failed:%'
        or app_settings.updated_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now', ${`-${NARRATE_LEASE_MINUTES} minutes`})
    returning key
  `) as { key: string }[];
  return claimed.length > 0;
}

async function finish(episodeId: string, error: string | null): Promise<void> {
  if (error) {
    await sql`
      update app_settings set value = ${`failed: ${error}`}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where key = ${markerKey(episodeId)}
    `;
  } else {
    await sql`delete from app_settings where key = ${markerKey(episodeId)}`;
  }
}

/** Voices the episode's script and saves the audio. Never throws. */
export async function narrateEpisode(id: string, redo: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const ep = await loadNarrateEpisode(id);
    if (!ep) throw new Error("We couldn't find that episode.");
    if (!ep.script?.trim()) throw new Error("This episode has no script to read");

    const pronunciations = (await sql`
      select * from show_pronunciations where show_id = ${ep.show_id} order by created_at asc
    `) as Pronunciation[];

    let tts: Awaited<ReturnType<typeof synthesize>>;
    try {
      tts = await synthesize(applyPronunciations(ep.script, pronunciations), ep.voice_id, ep.hosts, { userId: ep.user_id, showId: ep.show_id });
    } catch (err) {
      // Reported to Sentry here: the page only sees the friendly reason.
      sanitizeError(err, "episode narrate");
      const error = friendlyVoiceError(err);
      await finish(id, error);
      return { ok: false, error };
    }

    // The NEON plug (plug-1 / plug-2 audio folders) opens and closes every episode.
    tts = { ...tts, ...(await withPlugAudio(tts.audio, tts.contentType)) };
    const storage = getStorage();
    await storage.put(id, tts.audio, tts.contentType);
    const seconds = await recordingSeconds(tts.audio, ep.script);
    await sql`
      update episodes set
        audio_url = ${storage.url(id)}, byte_size = ${tts.audio.length}, duration_seconds = ${seconds},
        audio_content_type = ${tts.contentType},
        status = case when ${ep.hold_for_council} or status = 'published' then status
          when scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then 'scheduled'
          else 'published' end,
        published_at = case when ${ep.hold_for_council} then published_at
          when status <> 'published' and scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then null
          else strftime('%Y-%m-%dT%H:%M:%fZ','now') end
      where id = ${id} and (${redo} or audio_url is null)
    `;
    await finish(id, null);
    return { ok: true };
  } catch (err) {
    sanitizeError(err, "episode narrate");
    const error = err instanceof Error ? err.message : String(err);
    await finish(id, error).catch(() => {});
    return { ok: false, error };
  }
}
