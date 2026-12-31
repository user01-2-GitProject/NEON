// Text-to-speech abstraction. Supports OpenAI, ElevenLabs, local/self-hosted,
// and free Microsoft Edge voices. Long scripts are chunked and the resulting
// mp3 buffers concatenated.
//
// The show's voice id picks the engine first ("edge:..." is always Edge,
// "kokoro:..." is always Kokoro), so a free voice stays free even
// when the app-wide setting is OpenAI. Anything else uses the app-wide
// provider from Settings → Voice.

import { personalVoiceKey } from "./personal-voice-keys";
import { assemblyAiSpeech } from "@/lib/assemblyai";
import { audioTools } from "@/lib/audio-tools";
import { fishSpeech, isPublicFishVoice } from "@/lib/fish";
import { joinMp3 } from "@/lib/mp3";
import { pickOpenAiVoice, resolveTtsConfig, type TtsConfig, type TtsProvider } from "@/lib/settings";
import { DEFAULT_EDGE_VOICE, sameVoice, standInVoices, voiceAllowedForShow, VOICE_CATALOG, voiceName, voiceSource } from "@/lib/voices";
import { fetchWithTimeout, withRequestTimeout } from "@/lib/request-timeout";
import { cloneIdOf, isCloneVoice } from "@/lib/voice-clones";
import { estimateSecondsFromWords } from "@/lib/script-length";
import { inBatches } from "@/lib/in-batches";
import { recordVoice } from "@/lib/cost-log";
import { forMember, mayUseClonedVoices, mayUseOwnKey, voiceCredit } from "@/lib/resources";
import { paidWithCredit, VoiceCreditError } from "@/lib/voice-credit";
import { KOKORO_MAX_CHARS, KokoroClosedError, kokoroSpeech } from "@/lib/kokoro";
import { isVoiceService, type VoiceService } from "@/lib/voice-services";

const MAX_CHARS_PER_CHUNK = 3500;

export interface TtsResult {
  audio: Buffer;
  contentType: string;
  provider: string;
}

export interface TtsHost { name: string; voice: string }

// Callers that know whose show (or whose preview) this is pass the user id,
// so a Fish voice can speak with that user's own Fish key when they have one
// (and must, when bring-your-own-key mode is on — see lib/settings.ts).
//
// showId: which show is being read. A cloned voice ("clone:<id>") reads only
// its own show.
export interface TtsOptions {
  userId?: string | null; showId?: string | null; liveOpenAiKey?: string;
  /** Which piece of a recording this is, so credit pays for it once (lib/voice-credit.ts). */
  pieceId?: string;
  /** The episode's letters are already in Kokoro's count for today (lib/voice-stand-in.ts). */
  counted?: boolean;
  /** Read it in a similar voice when a free one can't. Episodes made in pieces
   * do that for the whole episode instead. */
  standIn?: boolean;
}


export function speakerRuns(script: string, hosts: TtsHost[]): { text: string; voice: string | null }[] {
  const byName = new Map(hosts.map((h) => [h.name.trim().toLowerCase(), h.voice]));
  const runs: { text: string; voice: string | null }[] = [];
  let current: { text: string; voice: string | null } | null = null;
  for (const line of script.replace(/\r\n/g, "\n").split("\n")) {
    const match = /^([^:\n]+):\s*(.*)$/.exec(line);
    if (match) {
      current = { text: match[2], voice: byName.get(match[1].trim().toLowerCase()) ?? null };
      runs.push(current);
    } else if (current && line.trim()) {
      current.text += `\n${line}`;
    }
  }
  return runs.filter((r) => r.text.trim());
}

export async function synthesize(
  script: string,
  voiceOverride?: string | null,
  hosts?: TtsHost[] | null,
  opts: TtsOptions = {},
): Promise<TtsResult> {
  if (hosts && hosts.length > 1) {
    const turns = speakerRuns(script, hosts);
    if (turns.length) {
      // Cloned voices run on one CPU container, so read those runs in order
      // instead of all at once (they'd only queue up and time out). Other
      // voices read a few pieces at a time: the free Edge voices go through
      // one audio container, and Microsoft drops streams when dozens are
      // opened at once (District Daily Dose failed every day this way).
      // Back-to-back turns in the same voice are read as one piece, so a long
      // two-host script isn't sent as dozens of tiny requests.
      const anyClone = turns.some((run) => isCloneVoice(run.voice || voiceOverride));
      const runs = anyClone ? turns : mergeSameVoiceRuns(turns, voiceOverride, EDGE_MAX_CHARS);
      const rendered = await inBatches(runs, anyClone ? 1 : VOICE_PIECES_AT_ONCE, (run) =>
        synthesizeText(run.text, run.voice || voiceOverride || null, opts),
      );
      return { audio: joinMp3(rendered.map((r) => r.audio)), contentType: "audio/mpeg", provider: rendered[0].provider };
    }
  }
  return synthesizeText(script, voiceOverride, opts);
}

// How many voice pieces of one episode are read at the same time.
const VOICE_PIECES_AT_ONCE = 2;

/**
 * Joins back-to-back speaker turns that are read in the same voice (a host
 * with no voice of their own reads in the show's voice) into one piece of at
 * most `limit` characters. Turns in different voices stay separate.
 */
export function mergeSameVoiceRuns(
  runs: { text: string; voice: string | null }[],
  fallback: string | null | undefined,
  limit: number,
): { text: string; voice: string | null }[] {
  const spoken = (voice: string | null) => voice || fallback || null;
  const out: { text: string; voice: string | null }[] = [];
  for (const run of runs) {
    const last = out.at(-1);
    if (last && spoken(last.voice) === spoken(run.voice) && last.text.length + 2 + run.text.length <= limit) {
      last.text = `${last.text}\n\n${run.text}`;
    } else {
      out.push({ ...run });
    }
  }
  return out;
}

// A host whose voice is "clone:<id>": the show's own cloned voice
// (lib/voice-clones.ts), spoken by Chatterbox in the voice container.
async function clonedTts(script: string, voiceId: string, opts: TtsOptions): Promise<TtsResult> {
  const cloneId = cloneIdOf(voiceId);
  if (!cloneId) throw new Error("That cloned voice id isn't valid. Pick the voice again in the show's settings.");
  const [{ sql }, engine] = await Promise.all([import("@/lib/db"), import("@/lib/voice-clone-engine")]);
  const clone = await engine.cloneForShow(sql, cloneId, opts.showId);
  const { cloneEpisodeRefusal } = await import("@/lib/limits");
  const refusal = await cloneEpisodeRefusal(sql, clone.show_id);
  if (refusal) throw new engine.CloneVoiceError(refusal);
  const buffers: Buffer[] = [];
  const say = await payer("clone", !mayUseClonedVoices(), opts.pieceId);
  for (const chunk of chunkText(script, engine.CLONE_MAX_CHARS)) buffers.push(await say(chunk, () => engine.speakCloned(chunk, clone)));
  await recordVoice("clone", script.length);
  return { audio: joinMp3(buffers), contentType: "audio/mpeg", provider: "clone" };
}

/** Runs one piece of speech, paid from the member's voice credit when it's their turn to pay. */
async function payer(service: VoiceService, onCredit: boolean, pieceId = crypto.randomUUID() as string): Promise<<T>(text: string, work: () => Promise<T>) => Promise<T>> {
  const who = onCredit ? voiceCredit() : null;
  if (!who) return (_text, work) => work();
  const [{ sql }, { getMembershipConfig }] = await Promise.all([import("@/lib/db"), import("@/lib/membership")]);
  const { voiceServices, creditOpen } = await getMembershipConfig();
  let part = 0;
  return (text, work) => paidWithCredit(sql, who, service, voiceServices[service], creditOpen, text, `${pieceId}:${part++}`, work);
}

/** What went wrong with a member's voice: which service and its answer's number.
 * The service's own words may repeat a key or tell about NEON's account, and
 * this text reaches the logs and the show's owner. */
function plainVoiceError(err: unknown, own: string | null): unknown {
  if (err instanceof VoiceCreditError) return err;
  const message = err instanceof Error ? err.message : String(err);
  const plain = /^[^:]*failed \(\d{3}\)/.exec(message)?.[0];
  if (plain) return new Error(`${plain}. ${own ? "Check your key and your credit with that service." : "Try again in a few minutes."}`);
  return own && message.includes(own) ? new Error("The voice service couldn't be reached.") : err;
}

/** On NEON's key only voices everyone can have: never a private one that NEON
 * keeps with a service, however its id was found. */
async function soldVoice(voiceId: string, fishKey: string | null): Promise<boolean> {
  if (voiceSource(voiceId) === "fish") return Boolean(fishKey) && isPublicFishVoice(voiceName(voiceId), fishKey!);
  return VOICE_CATALOG.some((v) => sameVoice(v.id, voiceId));
}

async function synthesizeText(script: string, voiceOverride?: string | null, opts: TtsOptions = {}): Promise<TtsResult> {
  try {
    return await readText(script, voiceOverride, opts);
  } catch (err) {
    const out = voiceSource(voiceOverride);
    if (!opts.standIn || (out !== "kokoro" && out !== "edge" && out !== "pocket")) throw err;
    console.warn(`[voice] ${err instanceof Error ? err.message : String(err)} Using a similar voice.`);
    return readText(script, standInVoices([voiceOverride], out).get(voiceOverride!), opts).catch(() => { throw err; });
  }
}

async function readText(script: string, voiceOverride?: string | null, opts: TtsOptions = {}): Promise<TtsResult> {
  if (isCloneVoice(voiceOverride)) return clonedTts(script, voiceOverride!, opts);
  // A voice kept for one show (RESERVED_VOICES) never reads anything else.
  if (!voiceAllowedForShow(voiceOverride, opts.showId)) {
    throw new Error("That voice belongs to another NEON show. Pick a different voice for this show.");
  }
  const source = voiceSource(voiceOverride);
  // NEON's machines take work from a line (lib/machine-jobs.ts): nothing can be
  // read by them while somebody waits for the answer.
  if (source === "pocket") throw new MachineVoiceError("This voice reads whole episodes only, so there's no sample of it yet.");
  const config = await resolveTtsConfig();
  // On a server of our own it is the local engine, as before.
  const rented = source === "kokoro" && !process.env.LOCAL_TTS_URL;
  let provider = opts.liveOpenAiKey ? "openai" : providerFor(voiceOverride, config.provider);
  const paid = provider !== "edge" && provider !== "local";
  const own = paid && opts.userId && source && mayUseOwnKey(source) ? await personalVoiceKey(opts.userId, source) : null;
  let onCredit = false;
  // Never spend a creator's personal credits for an unspecified voice.
  if (paid && !own && (opts.userId || forMember())) {
    const [{ sql }, { usesNeonVoiceKeys }] = await Promise.all([import("@/lib/db"), import("@/lib/limits")]);
    if (!(await usesNeonVoiceKeys(sql, opts.userId ?? ""))) {
      if (voiceCredit() && isVoiceService(source)) onCredit = true;
      else if (voiceOverride?.trim()) throw new Error("That voice needs your own key. Add it on the Voices page, or pick a free voice.");
      else provider = "edge";
    }
  }
  if (own && provider === "openai") config.openAiApiKey = own;
  if (own && provider === "assemblyai") config.assemblyAiApiKey = own;
  if (own && provider === "elevenlabs") config.elevenLabsApiKey = own;
  if(opts.liveOpenAiKey) config.openAiApiKey = opts.liveOpenAiKey;
  const voice = voiceOverride ? voiceName(voiceOverride) : voiceOverride;
  const chunks = chunkText(script, provider === "edge" ? EDGE_MAX_CHARS : rented ? KOKORO_MAX_CHARS : MAX_CHARS_PER_CHUNK);
  const buffers: Buffer[] = [];
  const fishKey = own ?? (config.fishByokRequired && !onCredit ? null : config.fishApiKey);

  const speak = async (chunk: string): Promise<Buffer> => {
    if (provider === "edge") {
      const edgeVoice = voiceSource(voiceOverride) === "edge" ? voice : null;
      return withRetries(() => edgeTts(chunk, edgeVoice), EDGE_TRIES);
    }
    if (provider === "fish") return fishTts(chunk, voiceSource(voiceOverride) === "fish" ? voice : null, config, fishKey);
    if (provider === "assemblyai") return assemblyTts(chunk, voiceSource(voiceOverride) === "assemblyai" ? voice : null, config);
    if (provider === "elevenlabs") return elevenLabs(chunk, voiceSource(voiceOverride) === "elevenlabs" ? voice : null, config);
    if (rented) return withRetries(() => kokoroSpeech(chunk, voice!, opts.counted), KOKORO_TRIES);
    if (provider === "local") return localOpenAICompatible(chunk, voice);
    return openai(chunk, voice, config);
  };
  try {
    if (onCredit && !(await soldVoice(voiceOverride!, fishKey))) throw new VoiceCreditError("That voice can't be paid with voice credit. Pick one from the list, or use your own key.");
    const say = onCredit && isVoiceService(source) ? await payer(source, true, opts.pieceId) : <T>(_text: string, work: () => Promise<T>) => work();
    for (const chunk of chunks) buffers.push(await say(chunk, () => speak(chunk)));
  } catch (err) {
    throw forMember() || own ? plainVoiceError(err, own) : err;
  }

  if (rented || (!own && provider !== "edge" && provider !== "local")) await recordVoice(rented ? "kokoro" : provider, script.length);

  // Joined without each piece's length header, so players don't stop or skip
  // where the first piece ends.
  return { audio: joinMp3(buffers), contentType: "audio/mpeg", provider: source === "kokoro" ? "kokoro" : provider };
}

/** Which engine reads this show: the voice id's own source wins over the app setting. */
export function providerFor(voiceId: string | null | undefined, appProvider: TtsProvider): TtsProvider {
  const source = voiceSource(voiceId);
  if (source === "openai") return "openai";
  if (source === "edge") return "edge";
  if (source === "kokoro") return "local";
  if (source === "fish") return "fish";
  if (source === "assemblyai") return "assemblyai";
  if (source === "elevenlabs") return "elevenlabs";
  return appProvider;
}

// AssemblyAI voices: any voice in their catalog, named by library slug
// ("aai-kyla") after "assemblyai:". The key is the site key from Settings →
// Voice (or ASSEMBLYAI_API_KEY).
async function assemblyTts(text: string, voiceId: string | null | undefined, config: TtsConfig): Promise<Buffer> {
  if (!config.assemblyAiApiKey) {
    throw new Error("No AssemblyAI key: paste one under Settings → Voice, or use a free voice.");
  }
  return assemblyAiSpeech({
    apiKey: config.assemblyAiApiKey,
    text,
    voiceId: voiceId || config.assemblyAiVoice,
    modelId: config.assemblyAiModel,
  });
}

// Fish Audio voices: any voice in Fish's public library, referenced by its
// Fish model id (the part after "fish:"). The key comes from the caller
// (lib/settings.ts): the acting user's own key when they have one; the site
// key covers everyone unless bring-your-own-key mode is on.
async function fishTts(text: string, referenceId: string | null | undefined, config: TtsConfig, apiKey: string | null): Promise<Buffer> {
  if (!referenceId) {
    throw new Error("That Fish Audio voice is missing its voice id. Pick the voice again from the list.");
  }
  if (!apiKey) {
    throw new Error(
      config.fishByokRequired
        ? "No Fish Audio key: add your own Fish Audio key in Settings to use Fish voices."
        : "No Fish Audio key: the site doesn't have a Fish Audio key yet. An owner can add one under Settings → Voice.",
    );
  }
  return fishSpeech({ apiKey, model: config.fishModel, text, referenceId });
}

// Free Microsoft Edge "Read aloud" voices: no key, no account. This is the
// same service the Edge browser uses, reached through the msedge-tts package.
// It's unofficial, so if Microsoft changes it the error below says so plainly
// and the script is kept (lib/generate.ts).
const EDGE_MAX_CHARS = 2500;
// The Edge service now and then drops a stream part way ("no turn.end
// received") or stalls. One piece is tried this many times before the
// episode fails; each try waits a little longer first.
const EDGE_TRIES = 3;
const KOKORO_TRIES = 2;
const EDGE_RETRY_WAIT_MS = 3_000;
// The container gives up on Microsoft after 90 seconds; this covers a
// container that never answers at all, so a piece can't hang the run.
const EDGE_CONTAINER_TIMEOUT_MS = 150_000;

class PermanentVoiceError extends Error {}
/** A voice that NEON's own machines read. */
export class MachineVoiceError extends Error {}

/** Tries fn up to `tries` times, waiting longer before each new try. */
export async function withRetries<T>(fn: () => Promise<T>, tries: number, waitMs = EDGE_RETRY_WAIT_MS): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (err instanceof PermanentVoiceError || err instanceof KokoroClosedError || attempt === tries) break;
      console.warn(`[voice] piece failed (try ${attempt}/${tries}), trying again: ${err instanceof Error ? err.message : String(err)}`);
      if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs * attempt));
    }
  }
  throw lastErr;
}

async function edgeTts(text: string, voice: string | null | undefined): Promise<Buffer> {
  // On Workers the Edge client's WebSocket library can't run; the audio
  // container does it (containers/audio, POST /edge-tts).
  const tools = await audioTools();
  if (tools) {
    // The signal cancels a timed-out request, so a retry doesn't pile a new
    // request onto the container on top of the old one.
    const audio = await withRequestTimeout(
      "Free voice failed (Microsoft Edge): the audio container",
      async (signal) => {
        const res = await tools.fetch("http://audio/edge-tts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: escapeXml(text), voice: voice || DEFAULT_EDGE_VOICE }),
          signal,
        });
        if (!res.ok) throw new Error(`Free voice failed (Microsoft Edge): ${(await res.text()).slice(0, 200)}`);
        return Buffer.from(await res.arrayBuffer());
      },
      EDGE_CONTAINER_TIMEOUT_MS,
    );
    if (!audio.length) throw new Error("Free voice failed (Microsoft Edge): no audio came back");
    return audio;
  }
  // On Workers without the container the package below can't open its
  // WebSocket; say what's actually wrong instead of a confusing socket error.
  if (onWorkers()) {
    throw new PermanentVoiceError("Free voice failed (Microsoft Edge): the audio container isn't connected to this site (AUDIO_TOOLS binding in wrangler.jsonc)");
  }
  const { MsEdgeTTS, OUTPUT_FORMAT } = await import("msedge-tts");
  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(voice || DEFAULT_EDGE_VOICE, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(escapeXml(text));
    const parts: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("timed out after 90 seconds")), 90_000);
      audioStream.on("data", (c: Buffer) => parts.push(Buffer.from(c)));
      audioStream.on("end", () => { clearTimeout(timer); resolve(); });
      audioStream.on("close", () => { clearTimeout(timer); resolve(); });
      audioStream.on("error", (e: Error) => { clearTimeout(timer); reject(e); });
    });
    const audio = Buffer.concat(parts);
    if (!audio.length) throw new Error("no audio came back");
    return audio;
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new Error(`Free voice failed (Microsoft Edge): ${why}`);
  } finally {
    try { tts.close(); } catch {}
  }
}

function onWorkers(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

// The Edge service reads SSML, so <, > and & in a script must be escaped.
function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

// Local / self-hosted voices via any OpenAI-compatible speech endpoint.
// Works with Kokoro-FastAPI, openedai-speech (Piper/Coqui/XTTS), LocalAI, etc.
// Set LOCAL_TTS_URL to the full endpoint, e.g. http://localhost:8000/v1/audio/speech.
// NOTE: when the app runs on Vercel it cannot reach your machine's localhost — run
// the app locally, or give the local engine a reachable URL (tunnel / self-host).
async function localOpenAICompatible(text: string, voiceOverride?: string | null): Promise<Buffer> {
  const url = process.env.LOCAL_TTS_URL;
  if (!url) throw new Error("LOCAL_TTS_URL is not set (point it at your local OpenAI-compatible TTS endpoint)");
  const model = process.env.LOCAL_TTS_MODEL || "tts-1";
  const voice = voiceOverride || process.env.LOCAL_TTS_VOICE || "alloy";

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const apiKey = process.env.LOCAL_TTS_API_KEY;
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetchWithTimeout(url, {
    method: "POST",
    headers,
    body: JSON.stringify({ model, voice, input: text, response_format: "mp3" }),
  }, "Local TTS request");
  if (!res.ok) {
    throw new Error(`Local TTS failed (${res.status}): ${await safeText(res)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function openai(text: string, voiceOverride: string | null | undefined, config: TtsConfig): Promise<Buffer> {
  const apiKey = config.openAiApiKey;
  if (!apiKey) {
    throw new Error("No OpenAI voice key: paste one under Settings → Voice, or use Script only narration");
  }
  const model = config.openAiModel;
  const voice = pickOpenAiVoice(voiceOverride, config.openAiVoice);

  const res = await fetchWithTimeout("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ model, voice, input: text, response_format: "mp3" }),
  }, "OpenAI TTS request");
  if (!res.ok) {
    throw new Error(`OpenAI TTS failed (${res.status}): ${await safeText(res)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function elevenLabs(text: string, voiceOverride: string | null | undefined, config: TtsConfig): Promise<Buffer> {
  const apiKey = config.elevenLabsApiKey;
  if (!apiKey) throw new Error("No ElevenLabs key. Paste one in Settings → Voice.");
  const voiceId = voiceOverride || process.env.ELEVENLABS_VOICE_ID || "21m00Tcm4TlvDq8ikWAM";
  // It becomes part of the address, so it can only be a plain id.
  if (!/^[\w-]{1,64}$/.test(voiceId)) throw new Error("That isn't an ElevenLabs voice.");
  const modelId = process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2";

  const res = await fetchWithTimeout(
    `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: {
        "xi-api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "audio/mpeg",
      },
      body: JSON.stringify({ text, model_id: modelId }),
    },
    "ElevenLabs TTS request",
  );
  if (!res.ok) {
    throw new Error(`ElevenLabs TTS failed (${res.status}): ${await safeText(res)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function safeText(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return "<no body>";
  }
}

// Split on paragraph/sentence boundaries, never mid-word, staying under the limit.
export function chunkText(text: string, limit: number): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (clean.length <= limit) return [clean];

  // A run-on "sentence" longer than the limit is split on words, so no piece
  // goes over the voice service's input cap.
  const sentences = clean.split(/(?<=[.!?])\s+/).flatMap((s) => splitLong(s, limit));
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if ((current + " " + sentence).trim().length > limit && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function splitLong(sentence: string, limit: number): string[] {
  if (sentence.length <= limit) return [sentence];
  const out: string[] = [];
  let current = "";
  for (const word of sentence.split(/\s+/)) {
    if (current && current.length + 1 + word.length > limit) {
      out.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) out.push(current);
  return out;
}

// We do not decode the mp3 to measure exact duration in the MVP.
export function estimateDurationSeconds(script: string, pace?: number): number {
  return estimateSecondsFromWords(script, pace);
}
