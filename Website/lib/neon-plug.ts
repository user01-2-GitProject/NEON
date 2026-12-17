// The NEON plug: every episode of every show opens with the audio file in the
// "plug-1" folder and ends with the one in "plug-2" (jimmy, Dec 17: "hardcode
// the plug into every show we create, it has to be automatic. No exceptions",
// then "have it play whatever file is in folder plug-1 and the end of the show
// play whatever file is in plug-2 so we can change it").
//
// The folders are in the neon-audio R2 bucket, beside the episodes. To change
// a plug, upload a new mp3 into the folder: the newest file wins, from the
// next episode on. Nothing in a show's setup can turn it off.

import { joinMp3, stripMp3Metadata, detectAudioType } from "@/lib/mp3";

export const PLUG_OPEN_FOLDER = "plug-1/";
export const PLUG_CLOSE_FOLDER = "plug-2/";

// For the writer: the plug is added for it, so it must not write its own.
// lib/claude.ts carries the same line (its tests load it with no imports).
export const PLUG_WRITER_RULE =
  "- NEON adds the network open and close lines to every episode automatically. Don't write them yourself: don't mention NEON or the Needlessly Engineered Online Network, and don't open with \"This is [show] on...\" or end with \"This has been [show]...\". Start right in with the episode's own intro and end on its own last line.";

export interface Plugs {
  open: Uint8Array | null;
  close: Uint8Array | null;
}

type ListedObject = { key: string; uploaded?: Date | string; size?: number };
export type PlugBucket = {
  list(opts: { prefix: string; limit?: number }): Promise<{ objects: ListedObject[] }>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
};

async function audioBucket(): Promise<PlugBucket | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return (env as unknown as { AUDIO?: PlugBucket }).AUDIO ?? null;
  } catch {
    return null; // Tests and local Node: no bucket, so no plug.
  }
}

// The newest mp3 in a folder, or null when the folder is empty. Files that
// aren't mp3 are skipped (an mp3 can be joined to the episode as it is).
export async function newestPlug(bucket: PlugBucket, folder: string): Promise<Uint8Array | null> {
  const { objects } = await bucket.list({ prefix: folder, limit: 1000 });
  const files = objects
    .filter((o) => o.key.length > folder.length && !o.key.endsWith("/") && (o.size ?? 1) > 0)
    .sort((a, b) => new Date(b.uploaded ?? 0).getTime() - new Date(a.uploaded ?? 0).getTime());
  for (const file of files) {
    const obj = await bucket.get(file.key);
    if (!obj) continue;
    const bytes = new Uint8Array(await obj.arrayBuffer());
    if (detectAudioType(bytes) === "audio/mpeg") return bytes;
    console.warn(`[plug] skipping ${file.key}: not an mp3`);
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

// plug-1 + episode + plug-2. Only mp3 episodes are joined; other formats (an
// uploaded wav) are left as they are.
export function wrapWithPlugs(audio: Buffer, contentType: string, plugs: Plugs): Buffer {
  if (!plugs.open && !plugs.close) return audio;
  if (!/mpeg|mp3/i.test(contentType || "")) return audio;
  if (startsWithPlug(audio, plugs.open)) return audio; // Already plugged.
  return joinMp3([...(plugs.open ? [plugs.open] : []), audio, ...(plugs.close ? [plugs.close] : [])]);
}

export async function withPlugAudio(audio: Buffer, contentType: string, bucket?: PlugBucket | null): Promise<Buffer> {
  return wrapWithPlugs(audio, contentType, await loadPlugs(bucket));
}

// True when the episode's audio frames begin with the open plug's frames, so
// a file is never plugged twice and the sentence fixer knows to skip it.
export function startsWithPlug(audio: Uint8Array, open: Uint8Array | null): boolean {
  if (!open) return false;
  const a = stripMp3Metadata(audio);
  const p = stripMp3Metadata(open);
  if (!p.length || a.length < p.length) return false;
  const n = Math.min(p.length, 4096);
  for (let i = 0; i < n; i++) if (a[i] !== p[i]) return false;
  return true;
}
