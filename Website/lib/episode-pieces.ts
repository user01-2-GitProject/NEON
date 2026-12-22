// Records an episode in pieces and joins them into one file, so its length
// doesn't matter: each piece is a queue message of its own, and only one piece
// is in memory at a time. An hour in one go would pass the 15 minutes a message
// may run and the 128 MB a Worker has.
//
// Pieces break between sentences or speakers, never inside one. The audio
// container brings every piece and plug to the same mp3 format, so they join
// frame to frame.

import { createHash } from "node:crypto";
import { audioTools } from "@/lib/audio-tools";
import { inBatches } from "@/lib/in-batches";
import { detectAudioType, joinMp3, mp3Seconds, stripMp3Metadata } from "@/lib/mp3";
import { loadPlugs, plugTag } from "@/lib/neon-plug";
import { resolveTtsConfig } from "@/lib/settings";
import { getStorage } from "@/lib/storage";
import { chunkText, mergeSameVoiceRuns, speakerRuns, synthesize, type TtsHost, type TtsOptions } from "@/lib/tts";

/** About three minutes of speech. */
const PIECE_CHARS = 2500;
/** Cloned voices are slow: about 40 seconds of speech takes minutes to make. */
const CLONE_PIECE_CHARS = 600;
const isClone = (voice: string | null | undefined) => /^\s*clone:/i.test(voice || "");

export interface Piece {
  /** Position plus a fingerprint of the words and voices. A script or voice
   * changed half way gives new ids, so old pieces are never mixed in. */
  id: string;
  lines: { text: string; voice: string | null }[];
}

export async function planPieces(script: string, voiceId: string | null, hosts: TtsHost[] | null): Promise<Piece[]> {
  let lines = hosts && hosts.length > 1 ? speakerRuns(script, hosts) : [];
  // One host, or a script with no "Name:" labels: the show's own voice.
  if (!lines.length) lines = [{ text: script, voice: null }];
  lines = lines.map((line) => ({ text: line.text, voice: line.voice || voiceId }));
  const clone = lines.some((line) => isClone(line.voice));
  if (!clone) lines = mergeSameVoiceRuns(lines, voiceId, PIECE_CHARS);
  lines = lines.flatMap(({ text, voice }) =>
    chunkText(text, isClone(voice) ? CLONE_PIECE_CHARS : PIECE_CHARS).map((part) => ({ text: part, voice })),
  );

  const groups: Piece["lines"][] = [];
  let size = 0;
  for (const line of lines) {
    if (!groups.length || clone || size + line.text.length > PIECE_CHARS) {
      groups.push([]);
      size = 0;
    }
    groups[groups.length - 1].push(line);
    size += line.text.length;
  }
  // The site-wide voice settings pick the voice when the show has none.
  const { provider, openAiVoice, openAiModel } = await resolveTtsConfig();
  return groups.map((group, i) => ({
    id: `${i}-${createHash("sha256").update(JSON.stringify([group, provider, openAiVoice, openAiModel])).digest("hex").slice(0, 16)}`,
    lines: group,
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

// "<piece id>_<milliseconds>_<voice service>"
const parseName = (name: string) => {
  const [id, ms, provider] = name.split("_");
  return { id, ms: Number(ms), provider };
};

/**
 * Records the first piece that isn't saved yet. True once every piece is.
 * `jobId` keeps the pieces of one recording together, so a retry carries on
 * from the last finished piece.
 */
export async function recordNextPiece(jobId: string, pieces: Piece[], opts: TtsOptions): Promise<boolean> {
  const storage = getStorage();
  const saved = new Set((await storage.listPieces(jobId)).map((p) => parseName(p.name).id));
  const missing = pieces.filter((p) => !saved.has(p.id));
  if (!missing.length) return true;
  const [piece] = missing;
  const atOnce = piece.lines.some((line) => isClone(line.voice)) ? 1 : 2;
  const spoken = await inBatches(piece.lines, atOnce, (line) => synthesize(line.text, line.voice, null, opts));
  const audio = await toMp3(spoken.map((s) => s.audio));
  await storage.putPiece(jobId, `${piece.id}_${Math.round(mp3Seconds(audio) * 1000)}_${spoken[0].provider}`, audio);
  return missing.length === 1;
}

export interface JoinedEpisode {
  size: number;
  /** Null when the length can't be read from the audio. */
  seconds: number | null;
  contentType: string;
  provider: string;
}

/** plug-1 + every piece in order + plug-2, saved as the episode's one mp3. */
export async function joinPieces(jobId: string, episodeId: string, pieces: Piece[]): Promise<JoinedEpisode> {
  const storage = getStorage();
  const saved = new Map((await storage.listPieces(jobId)).map((p) => [parseName(p.name).id, p]));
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
  };
}
