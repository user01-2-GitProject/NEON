// The sound of a donated voice: plain 24 kHz mono 16-bit wav, which is what the
// voice model listens to. The page makes it in the browser; here it is checked
// from its first byte, because a browser can be made to send anything.

export const RATE = 24_000;
const HEADER = 44;
export const LINE_SECONDS = { min: 2, max: 15 };
/** The voice model listens to this much and no more. */
export const CLIP_SECONDS = 30;
export const LINE_MAX_BYTES = HEADER + LINE_SECONDS.max * RATE * 2;
/** A twentieth of a second: short enough to see the gaps between words. */
const FRAME = RATE / 20;

export function toWav(samples: Int16Array): Uint8Array {
  const out = new Uint8Array(HEADER + samples.length * 2);
  const v = new DataView(out.buffer);
  const word = (at: number, text: string) => [...text].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  word(0, "RIFF");
  v.setUint32(4, out.length - 8, true);
  word(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  word(36, "data");
  v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(HEADER + i * 2, s, true));
  return out;
}

/** The sound in a wav made by toWav, or null for anything else at all. */
export function fromWav(bytes: Uint8Array): Int16Array | null {
  if (bytes.length <= HEADER || bytes.length % 2) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const samples = new Int16Array((bytes.length - HEADER) / 2);
  const right = toWav(new Int16Array(0)).subarray(0, HEADER);
  const want = new DataView(right.buffer, 0, HEADER);
  want.setUint32(4, bytes.length - 8, true);
  want.setUint32(40, bytes.length - HEADER, true);
  if (right.some((b, i) => b !== bytes[i])) return null;
  for (let i = 0; i < samples.length; i++) samples[i] = v.getInt16(HEADER + i * 2, true);
  return samples;
}

/** How loud each twentieth of a second is, from 0 to 1. */
function loudness(samples: Int16Array): number[] {
  const out: number[] = [];
  for (let at = 0; at + FRAME <= samples.length; at += FRAME) {
    let sum = 0;
    for (let i = at; i < at + FRAME; i++) sum += samples[i] * samples[i];
    out.push(Math.sqrt(sum / FRAME) / 32768);
  }
  return out;
}

/** What is wrong with a recorded line, in words for the person who read it, or null. */
export function soundProblem(samples: Int16Array): string | null {
  const seconds = samples.length / RATE;
  if (seconds < LINE_SECONDS.min) return "That was very short. Read the whole line, then press Stop.";
  if (seconds > LINE_SECONDS.max) return "That was a bit long. Read just this line, then press Stop.";
  const levels = loudness(samples).sort((a, b) => a - b);
  const at = (share: number) => levels[Math.floor((levels.length - 1) * share)];
  const voice = at(0.85);
  if (voice < 0.01) return "We could barely hear you. Move closer to the microphone and try again.";
  let clipped = 0;
  for (const s of samples) if (s > 32_600 || s < -32_600) clipped++;
  if (clipped > samples.length * 0.005) return "That was too loud and got scratchy. Move back a little and try again.";
  // The quietest moments, between the words, against the voice itself.
  if (at(0.05) > voice * 0.35) return "There's a lot of noise in the room. Find a quieter spot, or switch off a fan or TV, and try again.";
  return null;
}

/** The line without the silence before and after it. */
function trimmed(samples: Int16Array): Int16Array {
  const levels = loudness(samples);
  const floor = Math.max(...levels) * 0.06;
  const first = levels.findIndex((l) => l > floor);
  let last = levels.length - 1;
  while (last > first && levels[last] <= floor) last--;
  // Room for the start and end of a word.
  return first < 0 ? samples : samples.slice(Math.max(0, (first - 3) * FRAME), Math.min(samples.length, (last + 5) * FRAME));
}

/** All lines in one clip, a short breath apart, evenly loud, as long as the model listens. */
export function joinLines(lines: Int16Array[]): Int16Array {
  const breath = RATE * 0.35;
  const parts = lines.map(trimmed);
  const out = new Int16Array(Math.min(CLIP_SECONDS * RATE, parts.reduce((n, p) => n + p.length + breath, 0)));
  let at = 0;
  for (const p of parts) {
    if (at >= out.length) break;
    out.set(p.subarray(0, out.length - at), at);
    at += p.length + breath;
  }
  let peak = 1;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  const gain = Math.min(8, 26_000 / peak);
  return out.map((s) => Math.round(s * gain));
}
