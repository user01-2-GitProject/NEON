import { sql } from "@/lib/db";
import type { Lane } from "@/lib/jobs";
import { joinPieces, planPieces, recordNextPiece } from "@/lib/episode-pieces";
import { applyPronunciations } from "@/lib/pronounce";
import type { Pronunciation } from "@/lib/types";
import type { TtsHost } from "@/lib/tts";
import { getStorage } from "@/lib/storage";
import { trackCosts } from "@/lib/cost-log";
import { creditFor, getMembershipConfig, resourcesForRun } from "@/lib/membership";
import { mayUseClonedVoices, voiceCredit, withResources } from "@/lib/resources";
import { checkCreditFor } from "@/lib/voice-credit";
import { castVoices, forgetCast, standInAfter, stillGiven } from "@/lib/voice-stand-in";

/**
 * Records the next piece of a run's episode. After the last one it joins them
 * and publishes the episode, unless a check holds it or its slot is still to
 * come. Throws on failure; lib/clone-render.ts decides whether to try again.
 * `waiting`: the rest is up to NEON's machines, which send for the next step.
 */
export async function generateEpisodeAudio(episodeId: string, runId: string, lane?: Lane): Promise<{ complete: boolean; waiting?: boolean }> {
  const [run] = (await sql`select show_id from runs where id = ${runId}`) as { show_id: string }[];
  return withResources(run ? await resourcesForRun(sql, run.show_id, runId) : undefined, () =>
    trackCosts(sql, runId, () => recordEpisode(episodeId, runId, lane)));
}

async function recordEpisode(episodeId: string, runId: string, lane?: Lane): Promise<{ complete: boolean; waiting?: boolean }> {
  const rows = (await sql`
    select e.script, e.show_id, s.voice_id, s.hosts, s.user_id, r.scheduled_for
    from episodes e join shows s on s.id = e.show_id
    join runs r on r.show_id = e.show_id and r.episode_id = e.id
    where e.id = ${episodeId} and r.id = ${runId} and r.status = 'running'
      -- A rewrite started since: this run's checks don't cover the new script.
      and not exists (select 1 from runs n where n.episode_id = r.episode_id and (n.started_at, n.id) > (r.started_at, r.id))
  `) as { script: string; show_id: string; voice_id: string | null; hosts: TtsHost[] | null; user_id: string | null; scheduled_for: string | null }[];
  const episode = rows[0];
  if (!episode) throw new Error("The draft or generation run could not be found.");

  // Tricky words change only what the voice reads, never the saved script.
  const pronunciations = (await sql`
    select * from show_pronunciations where show_id = ${episode.show_id} order by created_at asc
  `) as Pronunciation[];
  const script = applyPronunciations(episode.script, pronunciations);
  const chosen = { voiceId: episode.voice_id, hosts: episode.hosts };
  const cast = await castVoices(runId, chosen, script, undefined, { showId: episode.show_id, slot: episode.scheduled_for });
  const pieces = await planPieces(script, cast.voiceId, cast.hosts);
  const payer = voiceCredit();
  if (payer) await checkCreditFor(sql, payer, await creditFor(pieces, payer.userId, mayUseClonedVoices(), await getMembershipConfig()));
  let recorded: boolean | "waiting";
  try {
    recorded = await recordNextPiece(runId, pieces, { userId: episode.user_id, showId: episode.show_id, counted: true },
      { episodeId, resume: { kind: "audio", episodeId, runId, lane } });
  } catch (err) {
    // The other free service reads the whole episode instead, starting now.
    if (!(await standInAfter(runId, err, chosen, script))) throw err;
    recorded = false;
  }
  await sql`update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${runId} and status = 'running'`;
  if (recorded === "waiting") return { complete: false, waiting: true };
  if (!recorded) return { complete: false };

  const audio = await joinPieces(runId, episodeId, pieces);
  const given = JSON.stringify(cast.donated ?? []);
  const completed = (await sql`
    update runs set status = 'done', tts_provider = ${audio.provider},
      heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${runId} and status = 'running'
      and not exists (select 1 from runs n where n.episode_id = runs.episode_id and (n.started_at, n.id) > (runs.started_at, runs.id))
      and not exists (select 1 from json_each(${given}) g where not exists (select 1 from voice_donations d where d.id = g.value and d.status = 'in_use'))
    returning id
  `) as { id: string }[];
  // A donated voice was taken back just now: the next step reads it all with a stand-in.
  if (!completed[0] && !(await stillGiven(sql, cast.donated))) return { complete: false };
  const saved = completed[0]
    ? ((await sql`
        update episodes set audio_url = ${getStorage().url(episodeId)}, byte_size = ${audio.size},
          audio_content_type = ${audio.contentType}, duration_seconds = coalesce(${audio.seconds}, episodes.duration_seconds),
          voices = ${JSON.stringify({ by: audio.providers, instead_of: cast.out, ...(cast.donated?.length ? { donated: cast.donated } : {}) })},
          status = case when review.hold then episodes.status
            when episodes.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then 'scheduled'
            else 'published' end,
          published_at = case when review.hold then episodes.published_at
            when episodes.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then null
            else strftime('%Y-%m-%dT%H:%M:%fZ','now') end
        from (
          select (coalesce(r.error, '') like 'Held %'
            or (s.fact_check_council and coalesce(r.fact_check->'council'->>'verdict', '') <> 'pass')
        -- Current news and sports also need the A (same rule as publishIfReady);
          -- history and true crime don't (lib/research.ts needsGradeA).
        or (coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
          and (exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports')) and not exists (select 1 from json_each(s.genres) h where h.value in ('history', 'true-crime'))))) as hold
          from runs r join shows s on s.id = r.show_id where r.id = ${runId}
        ) as review
        where id = ${episodeId}
          and not exists (select 1 from json_each(${given}) g where not exists (select 1 from voice_donations d where d.id = g.value and d.status = 'in_use'))
        returning id
      `) as { id: string }[])
    : [];
  if (completed[0] && !saved[0] && !(await stillGiven(sql, cast.donated))) {
    // Between those two steps: the same.
    await sql`update runs set status = 'running', finished_at = null where id = ${runId} and status = 'done'`;
    return { complete: false };
  }
  if (!saved[0]) throw new Error("The generation run ended before its audio could be saved.");
  await getStorage().deletePieces(runId);
  await forgetCast(runId);
  return { complete: true };
}
