import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  DEFAULT_CROSSFADE_SECONDS,
  estimateSentenceStart,
  firstChangedSentence,
  probeMp3Duration,
  splitIntoSentences,
  spliceAudio,
} from "@/lib/audio-splice";
import { runsShows } from "@/lib/auth";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { requireCaller } from "@/lib/require-caller";
import { friendlyVoiceError } from "@/lib/generate";
import { applyPronunciations } from "@/lib/pronounce";
import { hasPlugMark, loadPlugs, markPlugged, wrapWithPlugs } from "@/lib/neon-plug";
import { getStorage } from "@/lib/storage";
import { estimateDurationSeconds, synthesize } from "@/lib/tts";
import { recastFor } from "@/lib/voice-stand-in";
import { parseVoicesUsed } from "@/lib/voices";
import type { Pronunciation } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };
const MAX_SCRIPT_CHARS = 300_000;

const fail = (status: number, error: string) => NextResponse.json({ error }, { status });

// Save an edited transcript. `was` is the script the editor started from, so a
// newer edit is never overwritten. With audio, the show's voice re-reads from
// the first changed sentence to the end, once, and that is crossfaded onto the
// original audio before it. Without audio only the text is saved.
// Owner-only like every other non-GET API route (middleware.ts).
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const body = (await req.json().catch(() => null)) as { was?: unknown; script?: unknown } | null;
  const was = body?.was;
  const updatedScript = body?.script;
  if (typeof was !== "string" || typeof updatedScript !== "string" || !updatedScript.trim() || updatedScript.length > MAX_SCRIPT_CHARS) {
    return fail(400, "Couldn't read that edit. Reload and try again.");
  }
  if (was === updatedScript) return fail(400, "Nothing was changed. Edit the text first.");

  let episode: {
    id: string;
    show_id: string;
    script: string | null;
    audio_url: string | null;
    pending_correction?: string | null;
    voice_id: string | null;
    hosts: { name: string; voice: string }[] | null;
    user_id: string | null;
    voices?: unknown;
  } | undefined;
  let pronunciations: Pronunciation[] = [];
  try {
    const rows = (await sql`
      select e.id, e.show_id, e.script, e.audio_url, e.pending_correction, e.voices, s.voice_id, s.hosts, s.user_id
      from episodes e join shows s on s.id = e.show_id
      where e.id = ${id}
    `) as typeof episode[];
    episode = rows[0];
    if (episode) {
      pronunciations = (await sql`
        select * from show_pronunciations where show_id = ${episode.show_id} order by created_at asc
      `) as Pronunciation[];
    }
  } catch (err) {
    console.error(`[splice] ${id} lookup: ${err instanceof Error ? err.message : String(err)}`);
    return fail(500, sanitizeError(err, "episode splice lookup"));
  }
  if (!episode) return fail(404, "Episode not found.");
  if (!(runsShows(caller) || (episode.user_id && episode.user_id === caller.userId))) return fail(404, "Episode not found.");
  if (!episode.script?.trim()) return fail(400, "This episode has no transcript to edit.");

  if (episode.script !== was) return fail(409, "The transcript changed in the meantime. Reload and try again.");

  if (episode.pending_correction) {
    // A person can still fix the held draft by hand, but not pay for a reread
    // or overwrite its original recording. The new text needs its own A.
    try {
      const saved = (await sql`
        update episodes set script = ${updatedScript}, pending_correction = ${randomUUID()}, approved_correction = null
        where id = ${id} and script = ${was} and pending_correction = ${episode.pending_correction}
          and not exists (select 1 from app_settings where key = ${`narrate_job:${id}`} and value = 'running'
            and updated_at > strftime('%Y-%m-%dT%H:%M:%fZ','now', '-30 minutes'))
        returning *
      `) as unknown[];
      if (!saved[0]) return fail(409, "The transcript changed or audio is being made. Reload and try again.");
      await sql`
        update runs set fact_check = json_remove(fact_check, '$.verdict', '$.council', '$.grade', '$.decider')
        where id = (select id from runs where episode_id = ${id} order by started_at desc, id desc limit 1)
      `;
      return NextResponse.json({ episode: saved[0], waitingForReview: true });
    } catch (err) {
      return fail(500, sanitizeError(err, "episode transcript save"));
    }
  }

  if (!episode.audio_url) {
    try {
      const saved = (await sql`
        update episodes set script = ${updatedScript}
        where id = ${id} and script = ${episode.script} and audio_url is null
        returning *
      `) as unknown[];
      if (!saved[0]) return fail(409, "The transcript changed in the meantime. Reload and try again.");
      return NextResponse.json({ episode: saved[0] });
    } catch (err) {
      return fail(500, sanitizeError(err, "episode transcript save"));
    }
  }

  const storage = getStorage();
  let original: Awaited<ReturnType<typeof storage.get>>;
  try {
    original = await storage.get(id);
  } catch (err) {
    console.error(`[splice] ${id} storage read: ${err instanceof Error ? err.message : String(err)}`);
    return fail(500, sanitizeError(err, "episode splice read"));
  }
  if (!original) return fail(409, "This episode's audio is missing.");

  const sentences = splitIntoSentences(was);
  const index = firstChangedSentence(was, updatedScript, sentences, (episode.hosts?.length ?? 0) > 1);
  const retold = updatedScript.slice(sentences[index].start);
  // STUB: no provider timestamps. Share the file's real length across the
  // sentences by word count, so this is close but not sample-accurate.
  const totalSeconds = (await probeMp3Duration(original.bytes)) ?? estimateDurationSeconds(episode.script);
  // An episode made with the NEON plug starts with plug-1 and ends with
  // plug-2: the sentences sit between them, and the new tail must end with
  // plug-2 again.
  const plugged = hasPlugMark(original.bytes);
  const plugs = plugged ? await loadPlugs() : { open: null, close: null };
  const openSeconds = plugs.open ? (await probeMp3Duration(Buffer.from(plugs.open.bytes))) ?? 0 : 0;
  const closeSeconds = plugs.close ? (await probeMp3Duration(Buffer.from(plugs.close.bytes))) ?? 0 : 0;
  const speechSeconds = Math.max(1, totalSeconds - openSeconds - closeSeconds);
  const boundarySeconds = openSeconds + estimateSentenceStart(sentences, index, speechSeconds);

  let replacement: Awaited<ReturnType<typeof synthesize>>;
  try {
    // Read by stand-ins: the new part has to sound like the rest.
    const out = parseVoicesUsed(episode.voices)?.instead_of;
    const cast = { voiceId: episode.voice_id, hosts: episode.hosts };
    const { voiceId, hosts } = out ? await recastFor(sql, cast, out) : cast;
    replacement = await synthesize(applyPronunciations(retold, pronunciations), voiceId, hosts, { userId: episode.user_id, showId: episode.show_id });
  } catch (err) {
    // Same friendly-error blind spot as narrate: report the voice failure
    // here so a dead TTS voice reaches Sentry.
    sanitizeError(err, "episode splice voice");
    return fail(502, friendlyVoiceError(err));
  }

  let audio: Buffer;
  try {
    audio = await spliceAudio({
      original: original.bytes,
      replacement: plugs.close
        ? (await wrapWithPlugs(replacement.audio, replacement.contentType, { open: null, close: plugs.close })).audio
        : replacement.audio,
      boundarySeconds,
      crossfadeSeconds: DEFAULT_CROSSFADE_SECONDS,
    });
    if (plugged) audio = markPlugged(audio);
  } catch (err) {
    // The editor shows a friendly error with no Sentry capture
    // on either side — report the ffmpeg failure here.
    sanitizeError(err, "episode splice ffmpeg");
    return fail(502, "The audio couldn't be spliced. Nothing was changed. Check that ffmpeg is installed.");
  }

  const durationSeconds = (await probeMp3Duration(audio)) ?? estimateDurationSeconds(updatedScript);
  let episodeRow: unknown;
  try {
    await storage.put(id, audio, "audio/mpeg");
    const rows = (await sql`
      update episodes set
        script = ${updatedScript},
        audio_url = ${storage.url(id)},
        byte_size = ${audio.length},
        audio_content_type = 'audio/mpeg',
        duration_seconds = ${durationSeconds}
      -- Its voice may have been taken back while this was made (lib/voice-donation.ts).
      where id = ${id} and audio_url is not null and voices is ${episode.voices ?? null}
      returning *
    `) as unknown[];
    if (!rows[0]) {
      await storage.delete(id);
      return fail(409, "This episode's recording changed while you were working on it. Open it again.");
    }
    episodeRow = rows[0];
  } catch (err) {
    console.error(`[splice] ${id} save: ${err instanceof Error ? err.message : String(err)}`);
    return fail(500, sanitizeError(err, "episode splice save"));
  }

  return NextResponse.json({
    episode: episodeRow,
    sentenceIndex: index,
    boundarySeconds,
    crossfadeSeconds: DEFAULT_CROSSFADE_SECONDS,
    stubbed: true,
    timingSource: "word-count",
    note: "Sentence timing is estimated by word count; the join may be off by a fraction of a second.",
  });
}
