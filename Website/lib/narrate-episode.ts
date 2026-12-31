import { createHash, randomUUID } from "node:crypto";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { friendlyVoiceError } from "@/lib/generate";
import { applyPronunciations } from "@/lib/pronounce";
import { getStorage } from "@/lib/storage";
import { joinPieces, planPieces, recordNextPiece } from "@/lib/episode-pieces";
import { enqueueJob, type Lane } from "@/lib/jobs";
import { retryWait } from "@/lib/retry-wait";
import { estimateSecondsFromWords } from "@/lib/script-length";
import { castVoices, forgetCast, standInAfter, stillGiven } from "@/lib/voice-stand-in";
import type { Pronunciation } from "@/lib/types";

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

/** Between two pieces it may wait its turn behind another episode. */
export const NARRATE_LEASE_MINUTES = 30;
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
  pending_correction?: string | null;
  approved_correction?: string | null;
  correction_grade_a?: boolean | number;
  narration_mode?: string | null;
  scheduled_for?: string | null;
}

export async function loadNarrateEpisode(id: string): Promise<NarrateEpisodeRow | null> {
  const rows = (await sql`
    select e.id, e.show_id, e.script, e.audio_url, s.voice_id, s.hosts, s.user_id,
      e.pending_correction, e.approved_correction, s.narration_mode, e.scheduled_for,
      coalesce((select r.fact_check->'council'->>'verdict' = 'pass'
        and r.fact_check->'grade'->>'score' = 'A'
        and coalesce(r.error, '') not like 'Held %'
        from runs r where r.episode_id = e.id order by r.started_at desc, r.id desc limit 1), false) as correction_grade_a,
      coalesce((
        select (coalesce(r.error, '') like 'Held %'
          or (s.fact_check_council and coalesce(r.fact_check->'council'->>'verdict', '') <> 'pass')
          -- Current news and sports also need the A (same rule as publishIfReady);
          -- history and true crime don't (lib/research.ts needsGradeA).
          or (coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
            and (exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports')) and not exists (select 1 from json_each(s.genres) h where h.value in ('history', 'true-crime')))))
        from runs r where r.episode_id = e.id order by r.started_at desc, r.id desc limit 1
      ), s.fact_check_council) as hold_for_council
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id}
  `) as NarrateEpisodeRow[];
  return rows[0] ?? null;
}

/** A fresh full check must cover the exact current script and revision. */
export function correctionApproved(ep: NarrateEpisodeRow): boolean {
  return Boolean(ep.pending_correction && ep.script && ep.correction_grade_a
    && ep.approved_correction === createHash("sha256").update(ep.script).digest("hex"));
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

type Step = { lane?: Lane; tries?: number; correction?: string };
export type NarrateResult = { ok: true; complete: boolean } | { ok: false; error: string };

/** Records the next piece of the episode's script and queues the one after.
 * After the last piece it saves the audio. Never throws. */
export async function narrateEpisode(id: string, redo: boolean, { lane, tries = 0, correction }: Step = {}): Promise<NarrateResult> {
  // Queue deliveries are at-least-once. Serialize each correction's render
  // steps, then use its revision to reject a replay after the swap.
  const leaseKey = correction ? `correction_render:${id}:${correction}` : null;
  const lease = correction ? randomUUID() : null;
  let locked = false;
  const release = async () => {
    if (!locked) return;
    await sql`delete from app_settings where key = ${leaseKey} and value = ${lease}`;
    locked = false;
  };
  // Still working: keeps the claim fresh, so the page goes on waiting.
  const goingOn = async () => {
    await sql`
      update app_settings set updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where key = ${markerKey(id)} and value = 'running'
    `;
    await release();
  };
  const next = async (step: Step, waitSeconds = 0) => {
    if (correction) step.correction = correction;
    await goingOn();
    await enqueueJob(
      { kind: "narrate", episodeId: id, redo, ...step },
      () => narrateEpisode(id, redo, step),
      waitSeconds,
    );
    return { ok: true, complete: false } as const;
  };
  try {
    if (leaseKey) {
      const rows = (await sql`
        insert into app_settings (key, value, updated_at)
        values (${leaseKey}, ${lease}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
        on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at
          where app_settings.updated_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now', '-30 minutes')
        returning key
      `) as { key: string }[];
      if (!rows.length) return { ok: true, complete: false };
      locked = true;
    }
    const ep = await loadNarrateEpisode(id);
    if (!ep) throw new Error("We couldn't find that episode.");
    if (!ep.script?.trim()) throw new Error("This episode has no script to read");
    // Ignore an already-completed/stale correction message. Even an old
    // ordinary Redo message cannot bypass a pending correction's review.
    if (correction && correction !== ep.pending_correction) return { ok: true, complete: true };
    if (ep.pending_correction && !correction) return { ok: true, complete: true };
    // A second copy of a message whose recording is already done.
    if (!correction) {
      const claimed = await sql`select key from app_settings where key = ${markerKey(id)} and value = 'running'`;
      if (!claimed.length) return { ok: true, complete: true };
    }
    if (ep.pending_correction && !correctionApproved(ep)) {
      const error = "Keep the original audio until the corrected script passes with an A.";
      await finish(id, error);
      return { ok: false, error };
    }

    const pronunciations = (await sql`
      select * from show_pronunciations where show_id = ${ep.show_id} order by created_at asc
    `) as Pronunciation[];
    const jobId = correction ? `narrate-${id}-${correction}` : `narrate-${id}`;
    const script = applyPronunciations(ep.script, pronunciations);
    const chosen = { voiceId: ep.voice_id, hosts: ep.hosts };
    const cast = await castVoices(jobId, chosen, script, undefined, { showId: ep.show_id, slot: ep.scheduled_for });
    const pieces = await planPieces(script, cast.voiceId, cast.hosts);

    let recorded: boolean | "waiting";
    try {
      recorded = await recordNextPiece(jobId, pieces, { userId: ep.user_id, showId: ep.show_id, counted: true },
        { episodeId: id, resume: { kind: "narrate", episodeId: id, redo, lane, ...(correction ? { correction } : {}) } });
    } catch (err) {
      // The other free service reads the whole episode instead, starting now.
      if (await standInAfter(jobId, err, chosen, script)) return await next({ lane });
      const wait = retryWait(tries + 1, err);
      if (wait) {
        console.warn(`[audio] ${id}: a piece failed (try ${tries + 1}), trying again in ${wait}s: ${err instanceof Error ? err.message : String(err)}`);
        return await next({ lane, tries: tries + 1 }, wait);
      }
      // Reported to Sentry here: the page only sees the friendly reason.
      sanitizeError(err, "episode narrate");
      const error = friendlyVoiceError(err);
      await finish(id, error);
      return { ok: false, error };
    }
    if (recorded === "waiting") {
      // NEON's machines have the rest: the last piece they hand in goes on from here.
      await goingOn();
      return { ok: true, complete: false };
    }
    if (!recorded) return await next({ lane });

    if (correction) {
      const fresh = await loadNarrateEpisode(id);
      if (!fresh || fresh.pending_correction !== correction || fresh.script !== ep.script || !correctionApproved(fresh)) {
        const error = "The corrected script changed or no longer has an A. The original audio is unchanged.";
        await finish(id, error);
        return { ok: false, error };
      }
    }
    const audio = await joinPieces(jobId, id, pieces);
    const given = JSON.stringify(cast.donated ?? []);
    await sql`
      update episodes set
        audio_url = ${getStorage().url(id)}, byte_size = ${audio.size},
        duration_seconds = ${audio.seconds ?? estimateSecondsFromWords(ep.script)},
        audio_content_type = ${audio.contentType},
        voices = ${JSON.stringify({ by: audio.providers, instead_of: cast.out, ...(cast.donated?.length ? { donated: cast.donated } : {}) })},
        corrections = case when ${Boolean(correction)} then null else corrections end,
        pending_correction = case when pending_correction = ${correction ?? null} then null else pending_correction end,
        approved_correction = case when pending_correction = ${correction ?? null} then null else approved_correction end,
        status = case when ${ep.hold_for_council} or status = 'published' then status
          when scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then 'scheduled'
          else 'published' end,
        published_at = case when ${ep.hold_for_council} or ${Boolean(correction)} then published_at
          when status <> 'published' and scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then null
          else strftime('%Y-%m-%dT%H:%M:%fZ','now') end
      where id = ${id} and (${redo} or audio_url is null)
        and (${correction ?? null} is null or (pending_correction = ${correction ?? null} and script = ${ep.script}))
        and not exists (select 1 from json_each(${given}) g where not exists (select 1 from voice_donations d where d.id = g.value and d.status = 'in_use'))
    `;
    // A donated voice was taken back just now: a stand-in reads it all.
    if (!(await stillGiven(sql, cast.donated))) return await next({ lane });
    await getStorage().deletePieces(jobId);
    await forgetCast(jobId);
    await finish(id, null);
    return { ok: true, complete: true };
  } catch (err) {
    sanitizeError(err, "episode narrate");
    const error = err instanceof Error ? err.message : String(err);
    await finish(id, error).catch(() => {});
    return { ok: false, error };
  } finally {
    await release().catch(() => {});
  }
}
