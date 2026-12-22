// Joining mp3 pieces from the voice service into one file.
//
// Each piece comes back as its own little mp3 file, and the first audio frame
// of each can be a "Xing"/"Info"/"VBRI" header that tells players how long the
// file is. Pasting the pieces end to end keeps those headers, so a player can
// believe the whole episode is only as long as the first piece (about 3-4
// minutes) and then skip or jump when it gets there. We drop ID3 tags and
// those length headers before joining, leaving plain audio frames.

const BITRATES_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2_L3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
const SAMPLE_RATES_V1 = [44100, 48000, 32000];

// Length in bytes of the Layer III frame whose header starts at `i`, or 0 if
// there's no valid header there.
export function frameLength(buf: Uint8Array, i: number): number {
  if (i + 4 > buf.length) return 0;
  if (buf[i] !== 0xff || (buf[i + 1] & 0xe0) !== 0xe0) return 0;
  const versionBits = (buf[i + 1] >> 3) & 0x03; // 0 = 2.5, 2 = 2, 3 = 1
  const layerBits = (buf[i + 1] >> 1) & 0x03; // 1 = Layer III
  if (versionBits === 1 || layerBits !== 1) return 0;
  const bitrateIdx = (buf[i + 2] >> 4) & 0x0f;
  const rateIdx = (buf[i + 2] >> 2) & 0x03;
  if (bitrateIdx === 0 || bitrateIdx === 15 || rateIdx === 3) return 0;
  const padding = (buf[i + 2] >> 1) & 0x01;
  const v1 = versionBits === 3;
  const bitrate = (v1 ? BITRATES_V1_L3 : BITRATES_V2_L3)[bitrateIdx] * 1000;
  const rate = SAMPLE_RATES_V1[rateIdx] / (v1 ? 1 : versionBits === 2 ? 2 : 4);
  return Math.floor(((v1 ? 144 : 72) * bitrate) / rate) + padding;
}

function id3v2Size(buf: Uint8Array): number {
  if (buf.length < 10 || buf[0] !== 0x49 || buf[1] !== 0x44 || buf[2] !== 0x33) return 0; // "ID3"
  const size = ((buf[6] & 0x7f) << 21) | ((buf[7] & 0x7f) << 14) | ((buf[8] & 0x7f) << 7) | (buf[9] & 0x7f);
  const footer = buf[5] & 0x10 ? 10 : 0;
  return 10 + size + footer;
}

function hasAscii(buf: Uint8Array, start: number, end: number, word: string): boolean {
  outer: for (let i = start; i + word.length <= end; i++) {
    for (let j = 0; j < word.length; j++) if (buf[i + j] !== word.charCodeAt(j)) continue outer;
    return true;
  }
  return false;
}

// A piece can arrive as a plain ArrayBuffer instead of a Uint8Array — that
// is what D1 hands back for a BLOB column, while the local sqlite driver
// returns a Buffer. Both are just bytes here, so normalize once at the door.
export function toUint8Array(input: Uint8Array | ArrayBuffer): Uint8Array {
  return input instanceof Uint8Array ? input : new Uint8Array(input);
}

// One piece with its tags and length header removed. Anything we can't
// recognize is passed through unchanged rather than risk cutting audio.
export function stripMp3Metadata(input: Uint8Array | ArrayBuffer): Uint8Array {
  const bytes = toUint8Array(input);
  let start = Math.min(id3v2Size(bytes), bytes.length);
  let end = bytes.length;
  if (end - start >= 128 && bytes[end - 128] === 0x54 && bytes[end - 127] === 0x41 && bytes[end - 126] === 0x47) {
    end -= 128; // ID3v1 "TAG" at the very end
  }
  // Skip any junk before the first frame (a few bytes at most).
  let first = start;
  while (first < Math.min(end, start + 4096) && frameLength(bytes, first) === 0) first++;
  if (first >= end || frameLength(bytes, first) === 0) return bytes.subarray(start, end);
  start = first;
  const len = frameLength(bytes, start);
  if (start + len <= end && (hasAscii(bytes, start + 4, start + Math.min(len, 64), "Xing") ||
      hasAscii(bytes, start + 4, start + Math.min(len, 64), "Info") ||
      hasAscii(bytes, start + 4, start + Math.min(len, 64), "VBRI"))) {
    start += len;
  }
  return bytes.subarray(start, end);
}

/** Playing time in seconds, counted from the audio frames. 0 when there are none. */
export function mp3Seconds(input: Uint8Array): number {
  const bytes = stripMp3Metadata(input);
  let seconds = 0;
  for (let i = 0, len = 0; (len = frameLength(bytes, i)) > 0; i += len) {
    const versionBits = (bytes[i + 1] >> 3) & 0x03;
    const rate = SAMPLE_RATES_V1[(bytes[i + 2] >> 2) & 0x03] / (versionBits === 3 ? 1 : versionBits === 2 ? 2 : 4);
    seconds += (versionBits === 3 ? 1152 : 576) / rate;
  }
  return seconds;
}

export function joinMp3(pieces: (Uint8Array | ArrayBuffer)[]): Buffer {
  if (pieces.length === 1) return Buffer.from(stripMp3Metadata(pieces[0]));
  return Buffer.concat(pieces.map((p) => stripMp3Metadata(p)));
}

// ---------------------------------------------------------------------------
// Uploaded episode audio (POST /api/episodes/[id]/audio).
//
// The upload used to store the caller-supplied Content-Type verbatim and the
// audio route served it back — so a text/html upload would render as a page
// on the NEON origin (stored XSS) for anyone who can fetch the audio URL,
// and the body was buffered with no size limit at all. Covers and avatars
// already validate magic bytes (lib/cover-upload.ts, lib/profile.ts); audio
// didn't. Only real audio formats are accepted now, and the stored type is
// the detected one, never the caller's.
export const AUDIO_UPLOAD_MAX_BYTES = 100 * 1024 * 1024; // The platform caps request bodies at 100 MB too.

export const AUDIO_CONTENT_TYPES = ["audio/mpeg", "audio/wav", "audio/mp4", "audio/ogg", "audio/flac"] as const;
export type AudioContentType = (typeof AUDIO_CONTENT_TYPES)[number];

/** The audio format these bytes actually are, from their magic bytes — or null. */
export function detectAudioType(buf: Uint8Array): AudioContentType | null {
  // MP3: an ID3v2 tag followed by a valid frame, or a valid frame at the start.
  if (buf.length >= 10 && buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) {
    const tag = id3v2Size(buf);
    return tag > 0 && frameLength(buf, tag) > 0 ? "audio/mpeg" : null;
  }
  if (frameLength(buf, 0) > 0) return "audio/mpeg";
  // WAV: "RIFF" + size + "WAVE".
  if (buf.length >= 12 && buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
      buf[8] === 0x57 && buf[9] === 0x41 && buf[10] === 0x56 && buf[11] === 0x45) return "audio/wav";
  // M4A/MP4 audio: a size word, then "ftyp".
  if (buf.length >= 8 && buf[4] === 0x66 && buf[5] === 0x74 && buf[6] === 0x79 && buf[7] === 0x70) return "audio/mp4";
  // Ogg: "OggS". FLAC: "fLaC".
  if (buf.length >= 4 && buf[0] === 0x4f && buf[1] === 0x67 && buf[2] === 0x67 && buf[3] === 0x53) return "audio/ogg";
  if (buf.length >= 4 && buf[0] === 0x66 && buf[1] === 0x4c && buf[2] === 0x61 && buf[3] === 0x43) return "audio/flac";
  return null;
}

/** The upload's bytes, checked: size, format, and the type to store them as. */
export function checkAudioUpload(buf: Buffer): { contentType: AudioContentType } | { error: string } {
  if (!buf.length) return { error: "That file is empty. Pick an audio file to upload." };
  if (buf.length > AUDIO_UPLOAD_MAX_BYTES) {
    return { error: "That audio file is over 100 MB. Split the episode or use a lower bitrate and try again." };
  }
  const contentType = detectAudioType(buf);
  if (!contentType) return { error: "That isn't an MP3, WAV, M4A, OGG or FLAC file. Pick an audio file to upload." };
  return { contentType };
}

/** The type an audio row may be served as. Older rows can carry any
 * caller-supplied type; only real audio types ever reach a browser. */
export function safeAudioContentType(raw: string | null | undefined): AudioContentType {
  return (AUDIO_CONTENT_TYPES as readonly string[]).includes(raw || "") ? (raw as AudioContentType) : "audio/mpeg";
}
