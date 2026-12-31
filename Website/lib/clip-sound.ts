// The sound for "Make a video clip", read in the maker's own browser.
//
// An episode's file is NEON's own mp3 at one steady bitrate, so any second of
// it sits at a known place in the file. That lets this listen to a long episode
// a minute at a time, which a phone can hold, and fetch only the few seconds a
// clip needs. Anything else is read whole.
import { frameLength } from "@/lib/mp3";
import { PER_SECOND, type Loudness } from "@/lib/clip";

const LISTEN_RATE = 8000;
const CHUNK_SECONDS = 60;
/** The largest file read whole. */
const WHOLE_LIMIT = 80_000_000;

export type EpisodeSound = {
  loudness: Loudness;
  /** The sound between two moments, ready to go in a video. */
  slice(from: number, to: number): Promise<AudioBuffer>;
};

type Steady = { size: number; start: number; bytesPerSecond: number };

async function bytes(src: string, from: number, to: number): Promise<{ data: Uint8Array; size: number; whole: boolean }> {
  const res = await fetch(src, { headers: { Range: `bytes=${from}-${to}` } });
  if (!res.ok) throw new Error("The episode's sound didn't load.");
  const data = new Uint8Array(await res.arrayBuffer());
  const total = Number(/\/(\d+)$/.exec(res.headers.get("content-range") ?? "")?.[1]);
  return { data, size: total || data.length, whole: res.status === 200 };
}

function firstFrame(data: Uint8Array): number {
  for (let i = 0; i < data.length - 4; i++) {
    const length = frameLength(data, i);
    if (length && frameLength(data, i + length)) return i;
  }
  return -1;
}

/** How the file is laid out, or null when its seconds can't be found by counting bytes. */
async function steady(src: string, seconds: number | null): Promise<Steady | null> {
  // From byte 1: a request from the very first byte would count as a play (lib/plays.ts).
  const { data, size, whole } = await bytes(src, 1, 65_536);
  if (whole) return null;
  let at = 0;
  // Skip a tag at the front, which may hold a picture. "ID3", less its first letter.
  if (data[0] === 0x44 && data[1] === 0x33) at = 9 + ((data[5] << 21) | (data[6] << 14) | (data[7] << 7) | data[8]);
  if (at > data.length - 8000) return null;
  const first = firstFrame(data.subarray(at));
  if (first < 0) return null;
  at += first;
  // Twenty frames of the same size are a steady bitrate; the length has to agree.
  let end = at;
  let time = 0;
  const sizes = new Set<number>();
  for (let i = 0; i < 20; i++) {
    const length = frameLength(data, end);
    if (!length) return null;
    sizes.add(length - ((data[end + 2] >> 1) & 1));
    const v1 = ((data[end + 1] >> 3) & 3) === 3;
    const rate = [44100, 48000, 32000][(data[end + 2] >> 2) & 3] / (v1 ? 1 : ((data[end + 1] >> 3) & 3) === 2 ? 2 : 4);
    time += (v1 ? 1152 : 576) / rate;
    end += length;
  }
  const bytesPerSecond = (end - at) / time;
  const start = at + 1;
  if (sizes.size > 1 || (seconds && Math.abs((size - start) / bytesPerSecond - seconds) > Math.max(2, seconds * 0.01))) return null;
  return { size, start, bytesPerSecond };
}

const decode = (data: Uint8Array, rate: number) => new OfflineAudioContext(1, 1, rate).decodeAudioData(data.slice().buffer as ArrayBuffer);

/** Loudness from a decoded piece, written where it belongs in the episode. */
function measure(sound: AudioBuffer, into: Float32Array, startsAt: number, from: number, to: number) {
  const left = sound.getChannelData(0);
  const right = sound.numberOfChannels > 1 ? sound.getChannelData(1) : left;
  const step = sound.sampleRate / PER_SECOND;
  for (let i = Math.round(from * PER_SECOND); i < Math.min(into.length, Math.round(to * PER_SECOND)); i++) {
    const a = Math.max(0, Math.round((i / PER_SECOND - startsAt) * sound.sampleRate));
    const b = Math.min(left.length, Math.round(a + step));
    let sum = 0;
    for (let n = a; n < b; n++) { const v = (left[n] + right[n]) / 2; sum += v * v; }
    into[i] = b > a ? Math.sqrt(sum / (b - a)) : 0;
  }
}

/** Listen to the whole episode. `progress` goes from 0 to 1. */
export async function listen(src: string, seconds: number | null, progress: (done: number) => void): Promise<EpisodeSound> {
  const file = await steady(src, seconds).catch(() => null);
  if (!file) return listenWhole(src, progress);
  const { size, start, bytesPerSecond } = file;
  const total = (size - start) / bytesPerSecond;
  /** A piece of the file, with a little before it: an mp3 needs a frame or two to get going. */
  const piece = async (from: number, to: number, rate: number) => {
    const lead = Math.max(0, from - 0.3);
    const offset = start + Math.floor(lead * bytesPerSecond);
    const { data } = await bytes(src, offset, Math.min(size - 1, start + Math.ceil((to + 0.3) * bytesPerSecond)));
    const first = Math.max(0, firstFrame(data));
    return { sound: await decode(data.subarray(first), rate), startsAt: (offset + first - start) / bytesPerSecond };
  };
  const values = new Float32Array(Math.ceil(total * PER_SECOND));
  const jobs: number[] = [];
  for (let at = 0; at < total; at += CHUNK_SECONDS) jobs.push(at);
  let done = 0;
  const work = async () => {
    for (let at = jobs.shift(); at !== undefined; at = jobs.shift()) {
      const to = Math.min(total, at + CHUNK_SECONDS);
      const { sound, startsAt } = await piece(at, to, LISTEN_RATE);
      measure(sound, values, startsAt, at, to);
      done += to - at;
      progress(done / total);
    }
  };
  await Promise.all([work(), work(), work()]);
  return {
    loudness: { values, seconds: total },
    async slice(from, to) {
      const { sound, startsAt } = await piece(from, to, 48_000);
      return cut(sound, from - startsAt, to - from);
    },
  };
}

async function listenWhole(src: string, progress: (done: number) => void): Promise<EpisodeSound> {
  const { data, size, whole } = await bytes(src, 1, WHOLE_LIMIT);
  if (size > WHOLE_LIMIT) throw new Error("This episode is too long to make a clip from here.");
  progress(0.5);
  // Asked for from byte 1. An mp3 starts at its next frame; any other kind of file needs its first byte back.
  const frame = whole ? 0 : firstFrame(data.subarray(0, 65_536));
  let file = data.subarray(Math.max(0, frame));
  if (frame < 0) {
    file = new Uint8Array(data.length + 1);
    file.set((await bytes(src, 0, 0)).data.subarray(0, 1));
    file.set(data, 1);
  }
  const sound = await decode(file, 24_000);
  const values = new Float32Array(Math.ceil(sound.duration * PER_SECOND));
  measure(sound, values, 0, 0, sound.duration);
  progress(1);
  return { loudness: { values, seconds: sound.duration }, slice: async (from, to) => cut(sound, from, to - from) };
}

/** One channel, exactly as long as asked, with the edges eased so the clip doesn't click. */
function cut(sound: AudioBuffer, from: number, seconds: number): AudioBuffer {
  const rate = sound.sampleRate;
  const out = new AudioBuffer({ length: Math.max(1, Math.round(seconds * rate)), numberOfChannels: 1, sampleRate: rate });
  const samples = out.getChannelData(0);
  const offset = Math.round(from * rate);
  for (let c = 0; c < sound.numberOfChannels; c++) {
    const source = sound.getChannelData(c);
    for (let i = 0; i < samples.length; i++) samples[i] += (source[offset + i] ?? 0) / sound.numberOfChannels;
  }
  const ease = Math.min(Math.round(rate * 0.03), samples.length >> 1);
  for (let i = 0; i < ease; i++) { samples[i] *= i / ease; samples[samples.length - 1 - i] *= i / ease; }
  return out;
}
