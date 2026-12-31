// The picture for "Make a video clip": a tall 1080 × 1920 video with the cover,
// the words as they're said and NEON's name, made in the maker's own browser.
// Nothing is uploaded and nothing runs on NEON's servers, so it costs nothing.
import type { Caption } from "@/lib/clip";

export const CLIP_WIDTH = 1080;
export const CLIP_HEIGHT = 1920;
const FPS = 24;
/** The last screen: where to hear the rest. */
export const END_SECONDS = 2.4;
const BARS = 41;
const INK = "#0d2230", CREAM = "#f9f2e2", GOLD = "#dcc48d", BRIGHT = "#f2d07f", BLUE = "#a9bfd0", LINE = "#a8895e";

export type ClipPicture = {
  show: string;
  site: string;
  cover: HTMLImageElement | null;
  logo: HTMLImageElement | null;
  captions: Caption[];
  /** Loudness of the clip, 100 readings a second. */
  loudness: Float32Array;
  /** How long the voice lasts. The end screen comes after. */
  seconds: number;
};

/** The same letters as the website, ready before the first frame. */
export async function clipFonts(): Promise<void> {
  const need: [string, string, FontFaceDescriptors][] = [["NEON Clip Display", "/embed-files/display.woff2", { weight: "700" }], ["NEON Clip Body", "/embed-files/body.woff2", { weight: "200 800" }]];
  await Promise.all(need.map(async ([name, file, look]) => {
    if ([...document.fonts].some((f) => f.family.replace(/"/g, "") === name)) return;
    try { document.fonts.add(await new FontFace(name, `url(${file})`, look).load()); } catch { /* the plain letters still read */ }
  }));
}

export function clipImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    // A picture from elsewhere would lock the canvas: better none than that.
    image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = src;
  });
}

const display = (size: number) => `700 ${size}px "NEON Clip Display", Georgia, serif`;
const body = (size: number, weight = 600) => `${weight} ${size}px "NEON Clip Body", Georgia, serif`;

/** Everything that doesn't move, drawn once. */
function backdrop(p: ClipPicture): HTMLCanvasElement {
  const canvas = Object.assign(document.createElement("canvas"), { width: CLIP_WIDTH, height: CLIP_HEIGHT });
  const c = canvas.getContext("2d")!;
  const sky = c.createLinearGradient(0, 0, 0, CLIP_HEIGHT);
  sky.addColorStop(0, "#16303e");
  sky.addColorStop(1, INK);
  c.fillStyle = sky;
  c.fillRect(0, 0, CLIP_WIDTH, CLIP_HEIGHT);
  c.strokeStyle = LINE;
  c.lineWidth = 2;
  c.strokeRect(27, 27, CLIP_WIDTH - 54, CLIP_HEIGHT - 54);
  c.globalAlpha = 0.5;
  c.lineWidth = 1;
  c.strokeRect(36.5, 36.5, CLIP_WIDTH - 73, CLIP_HEIGHT - 73);
  c.globalAlpha = 1;
  c.textBaseline = "middle";
  if (p.logo) {
    c.save();
    c.beginPath(); c.arc(126, 158, 46, 0, Math.PI * 2); c.clip();
    c.drawImage(p.logo, 80, 112, 92, 92);
    c.restore();
  }
  c.fillStyle = CREAM;
  c.font = display(58);
  c.fillText("NEON", 194, 160);
  c.textAlign = "right";
  c.fillStyle = BLUE;
  c.font = body(32, 500);
  c.fillText("AI-made show", 1000, 160);
  // The cover, in a thin frame lit from the top left like the website's buttons.
  const edge = c.createLinearGradient(150, 250, 930, 1030);
  edge.addColorStop(0, "#e3c98f"); edge.addColorStop(0.45, "#e3c98f"); edge.addColorStop(0.5, LINE); edge.addColorStop(0.58, "#7b6240");
  c.fillStyle = edge;
  c.fillRect(150, 250, 780, 780);
  c.fillStyle = INK;
  c.fillRect(153, 253, 774, 774);
  if (p.cover) {
    const side = Math.min(p.cover.naturalWidth, p.cover.naturalHeight);
    c.imageSmoothingQuality = "high";
    c.drawImage(p.cover, (p.cover.naturalWidth - side) / 2, (p.cover.naturalHeight - side) / 2, side, side, 162, 262, 756, 756);
  }
  c.textAlign = "center";
  c.fillStyle = GOLD;
  let size = 46;
  do { c.font = display(size); size -= 2; } while (size > 26 && c.measureText(p.show).width > 900);
  c.fillText(p.show, 540, 1090);
  c.font = body(34);
  c.fillText(p.site, 540, 1660);
  return canvas;
}

/** A line of words, the one being said in gold. Made smaller if it's too wide. */
function sentence(c: CanvasRenderingContext2D, words: string[], lit: number, y: number) {
  let size = 98;
  c.font = display(size);
  while (size > 44 && c.measureText(words.join(" ")).width > 910) { size -= 4; c.font = display(size); }
  const space = c.measureText(" ").width;
  let x = 540 - c.measureText(words.join(" ")).width / 2;
  c.textAlign = "left";
  words.forEach((word, i) => {
    c.fillStyle = i === lit ? BRIGHT : CREAM;
    c.fillText(word, x, y);
    x += c.measureText(word).width + space;
  });
}

/** Two short rows read better than one tiny one. */
function rows(words: string[]): number {
  const letters = words.join(" ").length;
  if (letters <= 20 || words.length < 2) return words.length;
  let cut = 1;
  let best = Infinity;
  for (let i = 1; i < words.length; i++) {
    const uneven = Math.abs(words.slice(0, i).join(" ").length - letters / 2);
    if (uneven < best) { best = uneven; cut = i; }
  }
  return cut;
}

export type Painter = (c: CanvasRenderingContext2D, at: number) => void;

/** Draws any moment of the clip. The page's preview and the video use the same one. */
export function painter(p: ClipPicture): Painter {
  const still = backdrop(p);
  const peak = p.loudness.reduce((m, v) => Math.max(m, v), 0) || 1;
  const uneven = Array.from({ length: BARS }, (_, i) => 0.55 + 0.45 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)));
  return (c, at) => {
    c.drawImage(still, 0, 0);
    c.textBaseline = "middle";
    if (at >= p.seconds) {
      c.globalAlpha = Math.min(1, (at - p.seconds) / 0.25 + 0.1);
      sentence(c, ["Hear", "the", "rest", "free"], -1, 1240);
      sentence(c, ["on", "NEON"], 1, 1360);
      c.globalAlpha = 1;
      return;
    }
    const now = p.captions.find((x) => at >= x.from && at < x.to) ?? (p.captions[0] && at < p.captions[0].from ? p.captions[0] : undefined);
    if (now) {
      const words = now.words.map((w) => w.text);
      let lit = -1;
      now.words.forEach((w, i) => { if (at >= w.at) lit = i; });
      const cut = rows(words);
      if (cut === words.length) sentence(c, words, lit, 1285);
      else { sentence(c, words.slice(0, cut), lit, 1228); sentence(c, words.slice(cut), lit - cut, 1344); }
    }
    c.fillStyle = GOLD;
    const middle = (BARS - 1) / 2;
    for (let i = 0; i < BARS; i++) {
      const away = Math.abs(i - middle);
      const loud = (p.loudness[Math.max(0, Math.round((at - away * 0.03) * 100))] ?? 0) / peak;
      const high = Math.max(5, 62 * Math.sqrt(loud) * uneven[i] * (1 - (0.5 * away) / middle));
      c.fillRect(153 + i * 19, 1512 - high, 9, high * 2);
    }
  };
}

export class CantMakeVideo extends Error {}

/** Draw and encode the whole clip. `progress` goes from 0 to 1. */
export async function makeClip(p: ClipPicture, sound: AudioBuffer, progress: (done: number) => void, stop: AbortSignal): Promise<Blob> {
  // Only this page needs the video maker, so only this page loads it.
  const { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } = await import("mediabunny");
  if (!(await canEncodeVideo("avc", { width: CLIP_WIDTH, height: CLIP_HEIGHT }))) throw new CantMakeVideo("This browser can't make videos.");
  if (!(await canEncodeAudio("aac"))) (await import("@mediabunny/aac-encoder")).registerAacEncoder();

  const canvas = Object.assign(document.createElement("canvas"), { width: CLIP_WIDTH, height: CLIP_HEIGHT });
  const c = canvas.getContext("2d", { alpha: false })!;
  const paint = painter(p);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const picture = new CanvasSource(canvas, { codec: "avc", bitrate: 3_500_000, keyFrameInterval: 2 });
  const voice = new AudioBufferSource({ codec: "aac", bitrate: 128_000 });
  output.addVideoTrack(picture, { frameRate: FPS });
  output.addAudioTrack(voice);
  await output.start();
  try {
    // The sound runs to the end of the last screen, so no app cuts it off early.
    const whole = new AudioBuffer({ length: Math.ceil((p.seconds + END_SECONDS) * sound.sampleRate), numberOfChannels: 1, sampleRate: sound.sampleRate });
    whole.copyToChannel(sound.getChannelData(0), 0);
    const speaking = voice.add(whole).then(() => voice.close());
    const frames = Math.round((p.seconds + END_SECONDS) * FPS);
    for (let i = 0; i < frames; i++) {
      stop.throwIfAborted();
      paint(c, i / FPS);
      await picture.add(i / FPS, 1 / FPS);
      if (i % 6 === 0) {
        progress(i / frames);
        await new Promise((next) => setTimeout(next));
      }
    }
    picture.close();
    await speaking;
    await output.finalize();
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  }
  progress(1);
  return new Blob([output.target.buffer!], { type: "video/mp4" });
}
