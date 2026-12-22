import { withPlugAudio } from "@/lib/neon-plug";
import { sql } from "@/lib/db";
import { applyPronunciations } from "@/lib/pronounce";
import type { Pronunciation } from "@/lib/types";
import { joinMp3 } from "@/lib/mp3";
import { synthesize, chunkText, speakerRuns, type TtsHost } from "@/lib/tts";
import { getStorage } from "@/lib/storage";
import { measuredSeconds } from "@/lib/recording-length";

const CLONE_UNIT_CHARS = 600;
const isCloneVoice = (v: string | null | undefined) => /^\s*clone:/i.test(v || "");

export async function generateEpisodeAudio(episodeId: string, runId: string): Promise<{ complete: boolean }> {
  try {
    const rows = (await sql`
      select e.script, e.show_id, s.voice_id, s.hosts, s.user_id
      from episodes e join shows s on s.id = e.show_id
      join runs r on r.show_id = e.show_id and r.episode_id = e.id
      where e.id = ${episodeId} and r.id = ${runId} and r.status = 'running'
        and not exists (select 1 from runs n where n.episode_id = r.episode_id and (n.started_at, n.id) > (r.started_at, r.id))
    `) as { script: string; show_id: string; voice_id: string | null; hosts: TtsHost[] | null; user_id: string | null }[];
    const episode = rows[0];
    if (!episode) throw new Error("The draft or generation run could not be found.");

    // Tricky words change only what the voice reads, never the saved script.
    const pronunciations = (await sql`
      select * from show_pronunciations where show_id = ${episode.show_id} order by created_at asc
    `) as Pronunciation[];
    const spoken = applyPronunciations(episode.script, pronunciations);

    // Multi-host shows read each speaker's lines in that host's own voice, so
    // the per-POST unit must be a speaker run (not a raw text slice) or both
    // hosts collapse into the show's single voice. Single-host shows keep the
    // simple character chunking. synthesize() still sub-chunks each unit for
    // the provider's own length limit.
    const hosts = episode.hosts ?? [];
    let units: { text: string; voice: string | null }[] =
      hosts.length > 1
        ? speakerRuns(spoken, hosts)
        : chunkText(spoken, 2500).map((text) => ({ text, voice: null }));
    // A multi-host script with no "Name:" labels yields no speaker runs. Rather
    // than crash on an empty array below, fall back to single-voice chunking so
    // the episode still renders (in the show's default voice).
    if (units.length === 0) {
      units = chunkText(spoken, 2500).map((text) => ({ text, voice: null }));
    }
    // A cloned voice records each piece in a queue message of its own (at
    // most 15 minutes), so its pieces stay short: ~40 seconds of speech.
    const chunks = units.flatMap((unit) =>
      isCloneVoice(unit.voice || episode.voice_id)
        ? chunkText(unit.text, CLONE_UNIT_CHARS).map((text) => ({ text, voice: unit.voice }))
        : [unit],
    );
    // D1 returns the data BLOB as an ArrayBuffer (the local sqlite driver
    // returns a Buffer); joinMp3 normalizes either, so type it as both.
    const existing = (await sql`
      select chunk_index, data, content_type, provider from episode_audio_chunks
      where run_id = ${runId} and episode_id = ${episodeId} order by chunk_index
    `) as { chunk_index: number; data: Uint8Array | ArrayBuffer; content_type: string; provider: string }[];
    const savedIndices = new Set(existing.map((chunk) => chunk.chunk_index));
    const chunkIndex = chunks.findIndex((_, index) => !savedIndices.has(index));

    if (chunkIndex !== -1) {
      const unit = chunks[chunkIndex];
      const tts = await synthesize(unit.text, unit.voice || episode.voice_id, null, { userId: episode.user_id, showId: episode.show_id });
      await sql`
        insert into episode_audio_chunks (run_id, episode_id, chunk_index, content_type, provider, data)
        values (${runId}, ${episodeId}, ${chunkIndex}, ${tts.contentType}, ${tts.provider}, ${tts.audio})
        on conflict (run_id, chunk_index) do nothing
      `;
      await sql`update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${runId} and status = 'running'`;
      if (savedIndices.size + 1 < chunks.length) return { complete: false };
    }

    const allChunks = (await sql`
      select data, content_type, provider from episode_audio_chunks
      where run_id = ${runId} and episode_id = ${episodeId} order by chunk_index
    `) as { data: Uint8Array | ArrayBuffer; content_type: string; provider: string }[];
    if (allChunks.length !== chunks.length) return { complete: false };

    // The NEON plug (plug-1 / plug-2 audio folders) opens and closes every episode.
    const { audio, contentType } = await withPlugAudio(
      joinMp3(allChunks.map((chunk) => chunk.data)),
      allChunks[0].content_type || "audio/mpeg",
    );
    const storage = getStorage();
    await storage.put(episodeId, audio, contentType);
    const seconds = await measuredSeconds(audio);
    const completed = (await sql`
      update runs set status = 'done', tts_provider = ${allChunks.at(-1)!.provider},
        heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId} and status = 'running'
      returning id
    `) as { id: string }[];
    const saved = completed[0]
      ? ((await sql`
          update episodes set audio_url = ${storage.url(episodeId)}, byte_size = ${audio.length},
            audio_content_type = ${contentType}, duration_seconds = coalesce(${seconds}, episodes.duration_seconds),
            status = case when review.hold then episodes.status
              when episodes.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then 'scheduled'
              else 'published' end,
            published_at = case when review.hold then episodes.published_at
              when episodes.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then null
              else strftime('%Y-%m-%dT%H:%M:%fZ','now') end
          from (
            select (coalesce(r.error, '') like 'Held %'
              or (s.fact_check_council and coalesce(r.fact_check->'council'->>'verdict', '') <> 'pass')
          -- News and sports also need the A (same rule as publishIfReady).
          or (coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
            and exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports')))) as hold
            from runs r join shows s on s.id = r.show_id where r.id = ${runId}
          ) as review
          where id = ${episodeId}
          returning id
        `) as { id: string }[])
      : [];
    if (!saved[0]) throw new Error("The generation run ended before its audio could be saved.");
    await sql`delete from episode_audio_chunks where run_id = ${runId}`;
    return { complete: true };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    await sql`
      update runs set status = 'failed',
        error = case when error like 'Held %' then error else ${reason} end, finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${runId} and status = 'running'
    `;
    throw err;
  }
}
