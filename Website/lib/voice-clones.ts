// Cloned voices: a show's hosts speaking in the real person's own voice.
//
// The owner of a show uploads a short, clean recording of the speaker (10 to
// 30 seconds is plenty) and confirms the speaker agreed to be cloned. The
// recording is kept in R2 (neon-audio, under voice-samples/, never served
// publicly) and the voice is used by id: a host whose voice is
// "clone:<id>" is read by the Chatterbox engine in the "voice" Cloudflare
// Container (containers/voice), speaking from that recording.
//
// A cloned voice belongs to one show. It can only be used to read that show's
// episodes (lib/tts.ts checks), and only the show's owner can add, hear or
// remove it (the routes under /api/shows/[id]/voices check).

import { randomUUID } from "node:crypto";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export const CLONE_PREFIX = "clone:";
export const MAX_CLONES_PER_SHOW = 6;
export const MIN_SAMPLE_BYTES = 40 * 1024;
export const MAX_SAMPLE_BYTES = 15 * 1024 * 1024;
export const SAMPLE_TYPES = [
  "audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a",
  "audio/m4a", "audio/aac", "audio/ogg", "audio/webm", "audio/flac", "audio/x-flac",
];

// The words the uploader confirms. Versioned: the exact text is stored with
// each voice, so changing this later doesn't rewrite what someone agreed to.
export const CONSENT_VERSION = "2026-12-08";
export function consentStatement(speaker: string, showTitle: string): string {
  return (
    `I confirm that ${speaker} is the person speaking in this recording, that ${speaker} has agreed ` +
    `to have their voice cloned and used to read episodes of "${showTitle}" on NEON, and that I will ` +
    `remove this voice if ${speaker} withdraws that agreement. (Consent wording ${CONSENT_VERSION})`
  );
}

export interface CloneSettings {
  exaggeration: number;
  cfgWeight: number;
  temperature: number;
}
// The settings the Cleo and Patrick clones were ear-approved with (Dec 5).
export const DEFAULT_CLONE_SETTINGS: CloneSettings = { exaggeration: 0.5, cfgWeight: 0.5, temperature: 0.8 };

export interface VoiceClone {
  id: string;
  show_id: string;
  name: string;
  sample_key: string;
  sample_type: string;
  sample_bytes: number;
  settings: CloneSettings;
  consent_speaker: string;
  consent_statement: string;
  consent_by_user_id: string;
  consent_at: string;
  created_at: string;
}

/** What the API shows the owner (no storage keys). */
export function publicClone(c: VoiceClone) {
  return {
    id: c.id,
    voice: `${CLONE_PREFIX}${c.id}`,
    name: c.name,
    sample_bytes: c.sample_bytes,
    settings: c.settings,
    consent: { speaker: c.consent_speaker, statement: c.consent_statement, confirmed_at: c.consent_at },
    created_at: c.created_at,
  };
}

export function isCloneVoice(voiceId: string | null | undefined): boolean {
  return typeof voiceId === "string" && voiceId.trim().toLowerCase().startsWith(CLONE_PREFIX);
}

/** "clone:<id>" -> "<id>", else null. */
export function cloneIdOf(voiceId: string | null | undefined): string | null {
  if (!isCloneVoice(voiceId)) return null;
  const id = voiceId!.trim().slice(CLONE_PREFIX.length).trim().toLowerCase();
  return /^[0-9a-f-]{36}$/.test(id) ? id : null;
}

function clampSetting(v: unknown, lo: number, hi: number, fallback: number): number {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number.parseFloat(v) : Number.NaN;
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}

export function coerceSettings(raw: unknown): CloneSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    exaggeration: clampSetting(o.exaggeration, 0.25, 2, DEFAULT_CLONE_SETTINGS.exaggeration),
    cfgWeight: clampSetting(o.cfgWeight, 0, 1, DEFAULT_CLONE_SETTINGS.cfgWeight),
    temperature: clampSetting(o.temperature, 0.05, 2, DEFAULT_CLONE_SETTINGS.temperature),
  };
}

function rowToClone(r: Record<string, unknown>): VoiceClone {
  let settings: unknown = {};
  try {
    settings = typeof r.settings === "string" ? JSON.parse(r.settings) : r.settings;
  } catch {
    settings = {};
  }
  return { ...(r as unknown as VoiceClone), settings: coerceSettings(settings) };
}

export async function listClones(db: SqlFn, showId: string): Promise<VoiceClone[]> {
  const rows = (await db`
    select * from voice_clones where show_id = ${showId} and deleted_at is null order by created_at asc
  `) as Record<string, unknown>[];
  return rows.map(rowToClone);
}

export async function getClone(db: SqlFn, id: string): Promise<VoiceClone | null> {
  const rows = (await db`
    select * from voice_clones where id = ${id} and deleted_at is null
  `) as Record<string, unknown>[];
  return rows[0] ? rowToClone(rows[0]) : null;
}

/** Problems with an upload, in plain words, or null if it's fine. */
export function sampleProblem(bytes: number, type: string): string | null {
  const t = (type || "").toLowerCase().split(";")[0].trim();
  if (!SAMPLE_TYPES.includes(t)) return "Upload a sound file (WAV, MP3, M4A, OGG, WebM or FLAC).";
  if (bytes < MIN_SAMPLE_BYTES) return "That recording is too short. Use 10 to 30 seconds of clear speech.";
  if (bytes > MAX_SAMPLE_BYTES) return "That recording is too big (15 MB at most). 10 to 30 seconds of speech is plenty.";
  return null;
}

export function cleanName(raw: unknown, max = 60): string {
  return typeof raw === "string" ? raw.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

export async function insertClone(
  db: SqlFn,
  c: Omit<VoiceClone, "created_at" | "id"> & { id?: string },
): Promise<VoiceClone> {
  const id = c.id ?? randomUUID();
  const rows = (await db`
    insert into voice_clones (
      id, show_id, name, sample_key, sample_type, sample_bytes, settings,
      consent_speaker, consent_statement, consent_by_user_id, consent_at
    ) values (
      ${id}, ${c.show_id}, ${c.name}, ${c.sample_key}, ${c.sample_type}, ${c.sample_bytes}, ${JSON.stringify(c.settings)},
      ${c.consent_speaker}, ${c.consent_statement}, ${c.consent_by_user_id}, ${c.consent_at}
    )
    returning *
  `) as Record<string, unknown>[];
  return rowToClone(rows[0]);
}

/** Removes the voice. The consent record stays; the recording is deleted. */
export async function retireClone(db: SqlFn, id: string): Promise<void> {
  await db`
    update voice_clones set deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${id} and deleted_at is null
  `;
}

export function sampleKey(showId: string, cloneId: string): string {
  return `voice-samples/${showId}/${cloneId}`;
}

// --- Recordings in R2 --------------------------------------------------------

type R2Obj = { arrayBuffer(): Promise<ArrayBuffer>; httpMetadata?: { contentType?: string } };
export type SampleBucket = {
  put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<R2Obj | null>;
  delete(key: string): Promise<void>;
};

export const SAMPLES_NEED_BUCKET = "Cloned voices need file storage (R2), which isn't switched on here.";

let injectedBucket: SampleBucket | null = null;
/** Tests: use this bucket instead of the Worker's AUDIO binding. */
export function useSampleBucket(b: SampleBucket | null) {
  injectedBucket = b;
}

async function bucket(): Promise<SampleBucket> {
  if (injectedBucket) return injectedBucket;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const b = (env as unknown as { AUDIO?: SampleBucket }).AUDIO;
    if (b) return b;
  } catch {
    // Not on Workers.
  }
  throw new Error(SAMPLES_NEED_BUCKET);
}

export async function putSample(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  await (await bucket()).put(key, bytes, { httpMetadata: { contentType } });
}

export async function getSample(key: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; contentType: string } | null> {
  const obj = await (await bucket()).get(key);
  if (!obj) return null;
  return { bytes: new Uint8Array(await obj.arrayBuffer()), contentType: obj.httpMetadata?.contentType || "audio/wav" };
}

export async function deleteSample(key: string): Promise<void> {
  await (await bucket()).delete(key);
}
