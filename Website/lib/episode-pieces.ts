// Records an episode in pieces and joins them into one file, so its length
// doesn't matter: each queue message records for about a minute, and only one
// piece is in memory at a time. An hour in one go would pass the 15 minutes a
// message may run and the 128 MB a Worker has.
//
// A piece is one speaker's turn, saved as soon as it's done. The free voices can
// drop half of what they're sent, so a drop must never cost the finished turns
// around it. Long turns break between sentences. The audio
// container brings every piece and plug to the same mp3 format, so they join
// frame to frame.

import { createHash } from "node:crypto";
import { audioTools } from "@/lib/audio-tools";
import { detectAudioType, joinMp3, mp3Seconds, stripMp3Metadata } from "@/lib/mp3";
import type { Job } from "@/lib/jobs";
import { loadPlugs, plugTag } from "@/lib/neon-plug";
import { resolveTtsConfig } from "@/lib/settings";
import { getStorage } from "@/lib/storage";
import { chunkText, mergeSameVoiceRuns, speakerRuns, synthesize, type TtsHost, type TtsOptions } from "@/lib/tts";

/** About three minutes of speech. */
const PIECE_CHARS = 2500;
/** Cloned voices are slow: about 40 seconds of speech takes minutes to make. */
const CLONE_PIECE_CHARS = 600;
/** NEON's machines: about a minute, so one that stops costs little. */
const MACHINE_PIECE_CHARS = 800;
/** One queue message goes on to the next piece until this has passed. */
const MESSAGE_MS = 60_000;
const isClone = (voice: string | null | undefined) => /^\s*clone:/i.test(voice || "");
const isMachine = (voice: string | null | undefined) => /^\s*pocket:/i.test(voice || "");

export interface Piece {
  /** Position plus a fingerprint of the words and voices. A script or voice
   * changed half way gives new ids, so old pieces are never mixed in. */
  id: string;
  line: { text: string; voice: string | null };
}

export async function planPieces(script: string, voiceId: string | null, hosts: TtsHost[] | null): Promise<Piece[]> {
  let lines = hosts && hosts.length > 1 ? speakerRuns(script, hosts) : [];
  // One host, or a script with no "Name:" labels: the show's own voice.
  if (!lines.length) lines = [{ text: script, voice: null }];
  lines = lines.map((line) => ({ text: line.text, voice: line.voice || voiceId }));
  const clone = lines.some((line) => isClone(line.voice));
  if (!clone) lines = mergeSameVoiceRuns(lines, voiceId, PIECE_CHARS);
  lines = lines.flatMap(({ text, voice }) =>
    chunkText(text, isClone(voice) ? CLONE_PIECE_CHARS : isMachine(voice) ? MACHINE_PIECE_CHARS : PIECE_CHARS)
      // One endless word would keep a machine busy for half an hour.
      .flatMap((part) => (isMachine(voice) ? part.match(new RegExp(`[^]{1,${MACHINE_PIECE_CHARS}}`, "g")) ?? [] : [part]))
      .map((part) => ({ text: part, voice })),
  );

  // The site-wide voice settings pick the voice when the show has none.
  const { provider, openAiVoice, openAiModel } = await resolveTtsConfig();
  return lines.map((line, i) => ({
    id: `${i}-${createHash("sha256").update(JSON.stringify([line, provider, openAiVoice, openAiModel])).digest("hex").slice(0, 16)}`,
    line,
  }));
}

/** Any audio formats in, plain mp3 frames in one shared format out. */
async function toMp3(parts: Uint8Array[]): Promise<Uint8Array> {
  const tools = await audioTools();
  // Tests and local Node have no container: only mp3 can be joined there.
  if (!tools) return joinMp3(parts.filter((p) => (detectAudioType(p) ?? "audio/mpeg") === "audio/mpeg"));
  const form = new FormData();
  parts.forEach((p, i) => form.set(`part${i}`, new Blob([new Uint8Array(p)])));
  const res = await tools.fetch("http://audio/join", { method: "POST", body: form });
  if (!res.ok) throw new Error(`The audio container couldn't join the recording (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return stripMp3Metadata(await res.arrayBuffer());
}

// "<piece id>_<milliseconds>_<voice service>", and "_<machine id>" after it
// when one of NEON's own machines read it.
const parseName = (name: string) => {
  const [id, ms, provider, machine] = name.split("_");
  return { id, ms: Number(ms), provider, machine };
};

/** The saved pieces of a recording. What a machine read counts only while that
 * machine is switched on: it may be off for being in the wrong hands. */
async function savedPieces(jobId: string): Promise<{ name: string; size: number }[]> {
  const saved = await getStorage().listPieces(jobId);
  const machines = [...new Set(saved.flatMap((p) => parseName(p.name).machine ?? []))];
  if (!machines.length) return saved;
  const { sql } = await import("@/lib/db");
  const rows = (await sql`
    select id from machines where enabled = 1 and id in (select value from json_each(${JSON.stringify(machines)}))
  `) as { id: string }[];
  const on = new Set(rows.map((r) => r.id));
  return saved.filter((p) => { const { machine } = parseName(p.name); return !machine || on.has(machine); });
}

/** The pieces that still have to be read. */
export async function missingPieces(jobId: string, pieces: Piece[]): Promise<Piece[]> {
  const saved = new Set((await savedPieces(jobId)).map((p) => parseName(p.name).id));
  return pieces.filter((p) => !saved.has(p.id));
}

/**
 * Records pieces that aren't saved yet, in order, for about a minute (one piece
 * for a cloned voice, which is slow). True once every piece is saved. `jobId`
 * keeps the pieces of one recording together, so a retry carries on from the
 * last finished piece. Throws only when the first piece it tries fails: after
 * that there is progress to keep, and the next message tries the failed one.
 *
 * Pieces for NEON's own machines go in their line instead, all at once
 * (lib/machine-jobs.ts). "waiting" once only those are left: whoever brings the
 * last one sends `line.resume`, so there is no next message to queue.
 */
export async function recordNextPiece(jobId: string, pieces: Piece[], opts: TtsOptions, line?: { episodeId: string; resume: Job }): Promise<boolean | "waiting"> {
  const storage = getStorage();
  const all = await missingPieces(jobId, pieces);
  const machine = all.filter((p) => isMachine(p.line.voice));
  if (machine.length && line) {
    const [{ sql }, { lineUp }] = await Promise.all([import("@/lib/db"), import("@/lib/machine-jobs")]);
    await lineUp(sql, jobId, line.episodeId, line.resume, machine.map((p) => ({ ...p, position: pieces.indexOf(p) })));
  }
  const missing = machine.length && line ? all.filter((p) => !machine.includes(p)) : all;
  const until = Date.now() + MESSAGE_MS;
  for (const [i, { id, line }] of missing.entries()) {
    if (i && (isClone(line.voice) || Date.now() > until)) return false;
    try {
      const spoken = await synthesize(line.text, line.voice, null, { ...opts, pieceId: id });
      const audio = await toMp3([spoken.audio]);
      await storage.putPiece(jobId, `${id}_${Math.round(mp3Seconds(audio) * 1000)}_${spoken.provider}`, audio);
    } catch (err) {
      if (!i) throw err;
      console.warn(`[audio] ${jobId}: a piece failed, trying again: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
  }
  if (machine.length && line) {
    const [{ sql }, { park }] = await Promise.all([import("@/lib/db"), import("@/lib/machine-jobs")]);
    return (await park(sql, jobId)) ? "waiting" : false;
  }
  return true;
}

export interface JoinedEpisode {
  size: number;
  /** Null when the length can't be read from the audio. */
  seconds: number | null;
  contentType: string;
  provider: string;
  /** Every voice service that read a part. */
  providers: string[];
}

/** plug-1 + every piece in order + plug-2, saved as the episode's one mp3. */
export async function joinPieces(jobId: string, episodeId: string, pieces: Piece[]): Promise<JoinedEpisode> {
  const storage = getStorage();
  const saved = new Map((await savedPieces(jobId)).map((p) => [parseName(p.name).id, p]));
  const files = pieces.map((piece) => {
    const file = saved.get(piece.id);
    if (!file) throw new Error("A piece of the recording is missing.");
    return file;
  });
  const plugs = await loadPlugs();
  const open = plugs.open && (await toMp3([plugs.open.bytes]));
  const close = plugs.close && (await toMp3([plugs.close.bytes]));
  const tag = open || close ? plugTag() : null;

  async function* chunks() {
    if (tag) yield tag;
    if (open) yield open;
    for (const file of files) {
      const bytes = await storage.getPiece(jobId, file.name);
      if (!bytes) throw new Error("A piece of the recording is missing.");
      yield bytes;
    }
    if (close) yield close;
  }
  const size = [tag, open, close].reduce((n, b) => n + (b?.length ?? 0), 0) + files.reduce((n, f) => n + f.size, 0);
  await storage.putChunks(episodeId, chunks(), size, "audio/mpeg");

  const speech = files.reduce((n, f) => n + parseName(f.name).ms, 0) / 1000;
  const seconds = Math.round(speech + (open ? mp3Seconds(open) : 0) + (close ? mp3Seconds(close) : 0));
  return {
    size,
    seconds: speech ? seconds : null,
    contentType: "audio/mpeg",
    provider: parseName(files[files.length - 1].name).provider,
    providers: [...new Set(files.map((f) => parseName(f.name).provider))],
  };
}
