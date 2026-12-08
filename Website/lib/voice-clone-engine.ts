// Speaks text in a cloned voice. The engine is Chatterbox (open source, the
// same engine and settings the Cleo and Patrick clones were ear-approved on),
// running in the "voice" Cloudflare Container (containers/voice). No outside
// voice service and no per-character fee: the cost is container CPU time.
//
//   POST /tts  multipart: text, reference (audio file), exaggeration,
//              cfg_weight, temperature  -> audio/mpeg
//
// Outside Workers (local dev), VOICE_CLONE_URL can point at the same server
// running on your own computer.

import { getClone, getSample, type VoiceClone } from "@/lib/voice-clones";

type Fetcher = { fetch(input: string, init?: RequestInit): Promise<Response> };

// Each call reads at most this much text; the container splits it further
// into sentences (Chatterbox speaks ~40 seconds per pass at most).
export const CLONE_MAX_CHARS = 1200;
// The model is CPU-bound: a long passage can take a few minutes.
const CLONE_TIMEOUT_MS = 12 * 60_000;
const RETRIES_WHILE_STARTING = 4;
let retryDelayMs = 20_000;
/** Tests: don't wait between retries. */
export function setRetryDelay(ms: number) {
  retryDelayMs = ms;
}

let injected: Fetcher | null = null;
/** Tests: use this server instead of the container. */
export function useVoiceEngine(f: Fetcher | null) {
  injected = f;
}

async function engine(): Promise<Fetcher> {
  if (injected) return injected;
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const ns = (env as unknown as { VOICE_CLONE?: { idFromName(n: string): unknown; get(id: unknown): Fetcher } }).VOICE_CLONE;
    if (ns) return ns.get(ns.idFromName("voice"));
  } catch {
    // Not on Workers.
  }
  const url = process.env.VOICE_CLONE_URL;
  if (url) {
    const base = url.replace(/\/$/, "");
    return { fetch: (input, init) => fetch(`${base}${new URL(input).pathname}`, init) };
  }
  throw new Error("Cloned voices aren't switched on here (the voice container isn't set up).");
}

export class CloneVoiceError extends Error {}

/**
 * The cloned voice for `cloneId`, checked against the show being read. A
 * cloned voice reads only its own show, so one show can't borrow (or a spec
 * can't point at) another show's real person.
 */
export async function cloneForShow(
  db: (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>,
  cloneId: string,
  showId: string | null | undefined,
): Promise<VoiceClone> {
  const clone = await getClone(db, cloneId);
  if (!clone) throw new CloneVoiceError("This show uses a cloned voice that was removed. Pick another voice for that host.");
  if (!showId || clone.show_id !== showId) {
    throw new CloneVoiceError("That cloned voice belongs to a different show, so it can't read this one.");
  }
  return clone;
}

export async function speakCloned(text: string, clone: VoiceClone): Promise<Buffer> {
  const sample = await getSample(clone.sample_key);
  if (!sample) throw new CloneVoiceError(`The recording for ${clone.name}'s voice is missing. Upload it again.`);
  const form = new FormData();
  form.set("text", text);
  form.set("reference", new Blob([sample.bytes], { type: sample.contentType }), "reference");
  form.set("exaggeration", String(clone.settings.exaggeration));
  form.set("cfg_weight", String(clone.settings.cfgWeight));
  form.set("temperature", String(clone.settings.temperature));

  const server = await engine();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLONE_TIMEOUT_MS);
  let res: Response;
  try {
    // 503: the container is still being placed (first start after a deploy).
    for (let attempt = 0; ; attempt++) {
      res = await server.fetch("http://voice/tts", { method: "POST", body: form, signal: controller.signal });
      if (res.status !== 503 || attempt >= RETRIES_WHILE_STARTING) break;
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, retryDelayMs));
    }
  } catch (err) {
    if (controller.signal.aborted) throw new Error("The cloned voice took too long to answer. Try again in a few minutes.");
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new Error(`Cloned voice failed (${res.status}): ${detail}`);
  }
  return Buffer.from(await res.arrayBuffer());
}
