// Fish Audio (fish.audio) text-to-speech, from Fish's own API docs
// (docs.fish.audio, OpenAPI spec):
//   - Every call carries the key as `Authorization: Bearer <key>`.
//   - POST /v1/tts speaks: JSON body { text, reference_id, format }, with the
//     engine chosen by the `model` header. The answer is raw audio bytes
//     (mp3 by default); errors are JSON { status, message }.
//   - GET /model lists voice models: page_size / page_number / sort_by
//     ("score" first), answering { total, items: [ModelEntity] }, where a
//     voice's id is `_id` and reference_id is that same id.
// A voice's NEON id is "fish:<_id>" (see lib/voices.ts).
//
// The voice list is the public library — the same for every key — so it is
// cached in memory for a few minutes instead of being fetched per picker.

import { fetchWithTimeout } from "@/lib/request-timeout";
import type { CatalogVoice } from "@/lib/voices";

export const FISH_API_BASE = "https://api.fish.audio";

const LIST_TTL_MS = 10 * 60 * 1000;
const LIST_PAGE_SIZE = 100;

export interface FishModelEntity {
  _id?: string;
  type?: string;
  title?: string;
  description?: string;
  tags?: string[];
  languages?: string[];
  visibility?: string;
  state?: string;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  es: "Spanish",
  ja: "Japanese",
  zh: "Chinese",
  ko: "Korean",
  fr: "French",
  de: "German",
  it: "Italian",
  pt: "Portuguese",
  ru: "Russian",
  ar: "Arabic",
  hi: "Hindi",
  nl: "Dutch",
  pl: "Polish",
  tr: "Turkish",
  sv: "Swedish",
  id: "Indonesian",
  vi: "Vietnamese",
  th: "Thai",
  uk: "Ukrainian",
};

function genderFromTags(tags: string[] | undefined): "man" | "woman" {
  const t = (tags ?? []).map((x) => x.toLowerCase());
  if (t.some((x) => x === "male" || x === "man" || x === "boy")) return "man";
  return "woman";
}

/** One Fish library entry as a picker voice; null when it can't speak. */
export function mapFishModel(m: FishModelEntity): CatalogVoice | null {
  const id = (m._id || "").trim();
  if (!id) return null;
  if (m.type && m.type !== "tts") return null;
  if (m.state && m.state !== "trained") return null;
  if (m.visibility === "private") return null;
  const lang = (m.languages ?? [])[0]?.toLowerCase().split("-")[0] ?? "";
  return {
    id: `fish:${id}`,
    label: (m.title || "").trim() || "Untitled Fish voice",
    source: "fish",
    free: false,
    gender: genderFromTags(m.tags),
    accent: LANGUAGE_NAMES[lang] ?? (lang ? lang.toUpperCase() : "Fish Audio"),
  };
}

const publicVoices = new Set<string>();

/** Whether a Fish voice is one anyone may use. Throws when Fish can't say. */
export async function isPublicFishVoice(id: string, apiKey: string): Promise<boolean> {
  if (publicVoices.has(id)) return true;
  if (!/^[\w-]{1,64}$/.test(id)) return false;
  const res = await fetchWithTimeout(`${FISH_API_BASE}/model/${id}`, { headers: { Authorization: `Bearer ${apiKey}` } }, "Fish Audio voice");
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`Fish Audio failed (${res.status}): ${await safeText(res)}`);
  if (((await res.json()) as FishModelEntity).visibility !== "public") return false;
  publicVoices.add(id);
  return true;
}

let listCache: { at: number; voices: CatalogVoice[] } | null = null;

/** The public Fish voice library, best first. Throws on a failed fetch. */
export async function listFishVoices(apiKey: string): Promise<CatalogVoice[]> {
  if (listCache && Date.now() - listCache.at < LIST_TTL_MS) return listCache.voices;
  const url = `${FISH_API_BASE}/model?page_size=${LIST_PAGE_SIZE}&page_number=1&sort_by=score`;
  const res = await fetchWithTimeout(url, { headers: { Authorization: `Bearer ${apiKey}` } }, "Fish Audio voice list");
  if (!res.ok) {
    throw new Error(`Fish Audio voice list failed (${res.status}): ${await safeText(res)}`);
  }
  const data = (await res.json()) as { items?: FishModelEntity[] };
  const voices = (data.items ?? []).map(mapFishModel).filter((v): v is CatalogVoice => v !== null);
  listCache = { at: Date.now(), voices };
  return voices;
}

/** Speak one chunk of text in one Fish voice; returns the mp3 bytes. */
export async function fishSpeech(opts: {
  apiKey: string;
  model: string;
  text: string;
  referenceId: string;
}): Promise<Buffer> {
  const body: Record<string, unknown> = {
    text: opts.text,
    format: "mp3",
    mp3_bitrate: 128,
  };
  if (opts.referenceId) body.reference_id = opts.referenceId;

  const res = await fetchWithTimeout(
    `${FISH_API_BASE}/v1/tts`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${opts.apiKey}`,
        "Content-Type": "application/json",
        model: opts.model,
      },
      body: JSON.stringify(body),
    },
    "Fish Audio TTS request",
  );
  if (!res.ok) {
    throw new Error(`Fish Audio failed (${res.status}): ${await safeText(res)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function safeText(res: Response): Promise<string> {
  try {
    const text = await res.text();
    try {
      const parsed = JSON.parse(text) as { message?: string };
      if (parsed?.message) return parsed.message.slice(0, 300);
    } catch {}
    return text.slice(0, 300);
  } catch {
    return "<no body>";
  }
}
