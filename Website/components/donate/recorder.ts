"use client";
// Records one line in the browser and turns it into the wav the website takes:
// 24 kHz, mono, 16 bits (lib/voice-donation-wav.ts). The sound goes to NEON's own
// website and nowhere else, and only when the line is finished.
import { LINE_SECONDS, RATE, toWav } from "@/lib/voice-donation-wav";

export interface Microphone {
  /** How loud it is right now, 0 to 1. */
  level(): number;
  start(): void;
  /** The line as a wav. */
  stop(): Promise<Uint8Array>;
  /** Switches the microphone off. */
  close(): void;
}

/** Opens the microphone. The browser asks the person first. */
export async function openMicrophone(): Promise<Microphone> {
  // The browser's tricks for phone calls make a voice sound thin.
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  const context = new AudioContext();
  await context.resume();
  const ear = context.createAnalyser();
  ear.fftSize = 1024;
  context.createMediaStreamSource(stream).connect(ear);
  const now = new Float32Array(ear.fftSize);
  let recorder: MediaRecorder | null = null;
  let parts: Blob[] = [];
  return {
    level() {
      ear.getFloatTimeDomainData(now);
      return Math.sqrt(now.reduce((n, s) => n + s * s, 0) / now.length);
    },
    start() {
      parts = [];
      recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      recorder.start();
    },
    async stop() {
      const running = recorder;
      if (!running || running.state === "inactive") throw new Error("not recording");
      const ended = new Promise((done) => running.addEventListener("stop", done, { once: true }));
      running.stop();
      await ended;
      return ourWav(await context.decodeAudioData(await new Blob(parts, { type: running.mimeType }).arrayBuffer()));
    },
    close() {
      if (recorder && recorder.state !== "inactive") recorder.stop();
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
    },
  };
}

async function ourWav(sound: AudioBuffer): Promise<Uint8Array> {
  const length = Math.min(Math.ceil(sound.duration * RATE), LINE_SECONDS.max * RATE);
  const offline = new OfflineAudioContext(1, Math.max(1, length), RATE);
  const source = offline.createBufferSource();
  source.buffer = sound;
  source.connect(offline.destination);
  source.start();
  return toWav(toInts((await offline.startRendering()).getChannelData(0)));
}

const toInts = (sound: Float32Array) => Int16Array.from(sound, (s) => Math.round(Math.max(-1, Math.min(1, s)) * 32767));

/** Something to send where there is no microphone, on a test copy only: four
 * seconds of humming in the rhythm of speech. It is nobody's voice. */
export function testSound(seed: number): Uint8Array {
  const pitch = 140 + seed * 25;
  return toWav(toInts(Float32Array.from({ length: RATE * 4 }, (_, i) => {
    const t = i / RATE;
    const word = Math.max(0, Math.sin(t * Math.PI * 3.1 + seed)) ** 0.6 * (Math.sin(t * 1.7 + seed) > -0.6 ? 1 : 0);
    return 0.22 * word * (Math.sin(2 * Math.PI * pitch * t) + 0.5 * Math.sin(4 * Math.PI * pitch * t) + 0.25 * Math.sin(6 * Math.PI * pitch * t));
  })));
}
