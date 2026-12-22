// The NEON plug: every episode of every show opens with the audio file in the
// "plug-1" folder and ends with the one in "plug-2" (jimmy, Dec 17: "hardcode
// the plug into every show we create, it has to be automatic. No exceptions",
// then "have it play whatever file is in folder plug-1 and the end of the show
// play whatever file is in plug-2 so we can change it", and "make it all
// available to us filetypes").
//
// The folders are in the neon-audio R2 bucket, beside the episodes. To change
// a plug, upload a new file into the folder: the newest one wins, from the
// next episode on. mp3, wav, m4a/mp4, ogg and flac all work: the audio
// container (containers/audio, POST /join) turns plug + episode + plug into
// one mp3. Nothing in a show's setup can turn it off.

import { audioTools } from "@/lib/audio-tools";
import { joinMp3, stripMp3Metadata, detectAudioType, type AudioContentType } from "@/lib/mp3";

export const PLUG_OPEN_FOLDER = "plug-1/";
export const PLUG_CLOSE_FOLDER = "plug-2/";

// For the writer: the plug is added for it, so it must not write its own.
// lib/claude.ts carries the same line (its tests load it with no imports).
export const PLUG_WRITER_RULE =
  "- NEON adds the network open and close lines to every episode automatically. Don't write them yourself: don't mention NEON or the Needlessly Engineered Online Network, and don't open with \"This is [show] on...\" or end with \"This has been [show]...\". Start right in with the episode's own intro and end on its own last line.";

export interface PlugFile {
  bytes: Uint8Array;
  type: AudioContentType;
}

export interface Plugs {
  open: PlugFile | null;
  close: PlugFile | null;
}

type ListedObject = { key: string; uploaded?: Date | string; size?: number };
export type PlugBucket = {
  list(opts: { prefix: string; limit?: number }): Promise<{ objects: ListedObject[] }>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};

type Joiner = (parts: PlugFile[]) => Promise<Buffer | null>;

async function audioBucket(): Promise<PlugBucket | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { AUDIO?: PlugBucket }).AUDIO ?? null;
  } catch {
    return null; // Tests and local Node: no bucket, so no plug.
  }
}

// The newest audio file in a folder, or null when there's none. Files that
// aren't audio (a note, a picture) are skipped.
export async function newestPlug(bucket: PlugBucket, folder: string): Promise<PlugFile | null> {
  const { objects } = await bucket.list({ prefix: folder, limit: 1000 });
  const files = objects
    .filter((o) => o.key.length > folder.length && !o.key.endsWith("/") && (o.size ?? 1) > 0)
    .sort((a, b) => new Date(b.uploaded ?? 0).getTime() - new Date(a.uploaded ?? 0).getTime());
  for (const file of files) {
    const obj = await bucket.get(file.key);
    if (!obj) continue;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    const type = detectAudioType(bytes);
    if (type) return { bytes, type };
    console.warn(`[plug] skipping ${file.key}: not an audio file`);
  }
  return null;
}

export async function loadPlugs(bucket?: PlugBucket | null): Promise<Plugs> {
  const b = bucket === undefined ? await audioBucket() : bucket;
  if (!b) return { open: null, close: null };
  try {
    const [open, close] = await Promise.all([newestPlug(b, PLUG_OPEN_FOLDER), newestPlug(b, PLUG_CLOSE_FOLDER)]);
    return { open, close };
  } catch (err) {
    // A storage hiccup must not throw away a finished episode.
    console.error(`[plug] couldn't read the plug folders: ${err instanceof Error ? err.message : String(err)}`);
    return { open: null, close: null };
  }
}

// ffmpeg in the audio container: any formats in, one mp3 out. null when the
// container isn't there (local Node, tests) or fails, so the caller can fall
// back to joining mp3 frames directly.
const containerJoin: Joiner = async (parts) => {
  try {
    const tools = await audioTools();
    if (!tools) return null;
    const form = new FormData();
    parts.forEach((p, i) => form.set(`part${i}`, new Blob([new Uint8Array(p.bytes)], { type: p.type })));
    const res = await tools.fetch("http://audio/join", { method: "POST", body: form });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 200)}`);
    const out = Buffer.from(await res.arrayBuffer());
    return out.length ? out : null;
  } catch (err) {
    console.error(`[plug] audio container join failed: ${err instanceof Error ? err.message : String(err)}`);
    return null;
  }
};

// A tiny ID3v2.3 tag with one TSSE frame saying the plug is in. The sentence
// fixer reads it to know the speech sits between plug-1 and plug-2.
const PLUG_MARK = "NEON plug";
export function plugTag(): Buffer {
  const text = Buffer.from(`\u0000${PLUG_MARK}`, "latin1");
  const frame = Buffer.concat([Buffer.from("TSSE", "latin1"), Buffer.from([0, 0, 0, text.length, 0, 0]), text]);
  const size = frame.length;
  const syncsafe = [(size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f];
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, ...syncsafe]), frame]);
}

// Re-marks a file that was rebuilt from a plugged one (the sentence fixer).
export function markPlugged(audio: Buffer): Buffer {
  return hasPlugMark(audio) ? audio : Buffer.concat([plugTag(), stripMp3Metadata(audio)]);
}

export function hasPlugMark(audio: Uint8Array): boolean {
  const head = Buffer.from(audio.subarray(0, 64)).toString("latin1");
  return head.startsWith("ID3") && head.includes(PLUG_MARK);
}

// plug-1 + episode + plug-2, as one mp3. With the audio container any mix of
// formats works; without it only mp3 pieces can be joined, so a non-mp3 plug
// is left out and a non-mp3 episode is left as it is.
export async function wrapWithPlugs(
  audio: Buffer,
  contentType: string,
  plugs: Plugs,
  joiner: Joiner = containerJoin,
): Promise<{ audio: Buffer; contentType: string }> {
  const unchanged = { audio, contentType };
  if (!plugs.open && !plugs.close) return unchanged;
  if (hasPlugMark(audio)) return unchanged; // Already plugged.
  const episode: PlugFile = { bytes: audio, type: detectAudioType(audio) ?? "audio/mpeg" };
  const parts = [plugs.open, episode, plugs.close].filter((p): p is PlugFile => Boolean(p));

  const joined = await joiner(parts);
  if (joined) return { audio: Buffer.concat([plugTag(), stripMp3Metadata(joined)]), contentType: "audio/mpeg" };

  if (episode.type !== "audio/mpeg") return unchanged;
  const mp3Parts = parts.filter((p) => p.type === "audio/mpeg");
  if (mp3Parts.length === 1) return unchanged;
  return { audio: Buffer.concat([plugTag(), joinMp3(mp3Parts.map((p) => p.bytes))]), contentType: "audio/mpeg" };
}

export async function withPlugAudio(
  audio: Buffer,
  contentType: string,
  bucket?: PlugBucket | null,
  joiner?: Joiner,
): Promise<{ audio: Buffer; contentType: string }> {
  return wrapWithPlugs(audio, contentType, await loadPlugs(bucket), joiner);
}
