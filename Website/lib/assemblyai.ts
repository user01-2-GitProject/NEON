// AssemblyAI text-to-speech, from AssemblyAI's own TTS docs
// (assemblyai.com/docs/tts):
//   - POST https://tts.us.assemblyai.com/v1/speech speaks: JSON body
//     { text, voice_id, model_id, encoding, stream }, with the API key in the
//     Authorization header (the raw key; "Bearer <key>" is accepted too).
//     The answer is raw audio bytes; errors are JSON { code, message, ... }.
//   - Voices are named by library slug ("aai-kyla"), by voice id, or by a
//     cloned voice's slug. The catalog lives in the AssemblyAI dashboard, so
//     NEON ids are "assemblyai:<slug>" and lib/voices.ts only lists the
//     starter voices. Text is capped at 5,000 characters per request, so
//     callers chunk first (lib/tts.ts does).

import { fetchWithTimeout } from "@/lib/request-timeout";

export const ASSEMBLYAI_TTS_URL = "https://tts.us.assemblyai.com/v1/speech";
export const ASSEMBLYAI_MAX_CHARS = 5000;

interface AssemblyError {
  code?: string;
  message?: string;
  error?: string;
  param?: string | null;
}

async function errorText(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as AssemblyError;
    const code = data.code || "error";
    const message = data.message || data.error || "the request failed";
    return data.param ? `${code} (${data.param}): ${message}` : `${code}: ${message}`;
  } catch {
    return "<no body>";
  }
}

/** Speak one chunk of text in one AssemblyAI voice; returns the mp3 bytes. */
export async function assemblyAiSpeech(opts: {
  apiKey: string;
  text: string;
  voiceId?: string | null;
  modelId?: string | null;
}): Promise<Buffer> {
  if (!opts.text.trim()) throw new Error("There's no text to speak.");
  if (opts.text.length > ASSEMBLYAI_MAX_CHARS) {
    throw new Error(`That piece of text is too long for AssemblyAI (${opts.text.length} characters; the limit is ${ASSEMBLYAI_MAX_CHARS}).`);
  }

  const body: Record<string, unknown> = {
    text: opts.text,
    // MP3 is what the rest of NEON's audio pipeline joins and stores.
    encoding: "mp3",
    // Buffered: the whole clip or an error, never a cut-off stream.
    stream: false,
  };
  if (opts.voiceId) body.voice_id = opts.voiceId;
  if (opts.modelId) body.model_id = opts.modelId;

  const res = await fetchWithTimeout(
    ASSEMBLYAI_TTS_URL,
    {
      method: "POST",
      headers: {
        Authorization: opts.apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    },
    "AssemblyAI TTS request",
  );
  if (!res.ok) {
    throw new Error(`AssemblyAI TTS failed (${res.status}): ${await errorText(res)}`);
  }
  return Buffer.from(await res.arrayBuffer());
}
