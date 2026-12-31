"use client";

import { useEffect, useRef, useState } from "react";
import { CASTING_VOICES } from "@/lib/four-questions";
import { pauseEpisode } from "@/lib/player-store";
import { voiceSampleLine } from "@/lib/preview";
import { sameVoice } from "@/lib/voices";

export type VoiceSample = { voice: string; state: "loading" | "playing" | "error"; message?: string } | null;

/** The free voices have a saved clip each. Any other voice is read on the spot. */
const savedClip = (voice: string) => {
  const free = CASTING_VOICES.find((v) => sameVoice(v.id, voice));
  return free ? `/api/voices/sample?voice=${encodeURIComponent(free.id)}` : undefined;
};
const FAILED = "That voice didn't play. Try again.";

/** Plays a short sample of any voice, one at a time; a second tap on the playing voice stops it. */
export function useHearVoice() {
  const [sample, setSample] = useState<VoiceSample>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clips = useRef(new Map<string, string>());
  // Only the latest press counts: a slow clip never starts over a newer one.
  const press = useRef(0);
  useEffect(() => () => { press.current++; audioRef.current?.pause(); }, []);
  async function hear(voice: string, label: string) {
    const mine = ++press.current;
    audioRef.current?.pause();
    if (sample?.voice === voice && sample.state === "playing") return setSample(null);
    let url = savedClip(voice) ?? clips.current.get(voice);
    try {
      setSample({ voice, state: "loading" });
      if (!url) {
        const res = await fetch("/api/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voice, script: voiceSampleLine(label) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || typeof data.audio_base64 !== "string") throw new Error(data.error || FAILED);
        const bytes = Uint8Array.from(atob(data.audio_base64), (c) => c.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: data.content_type || "audio/mpeg" }));
        clips.current.set(voice, url);
        if (press.current !== mine) return;
      }
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setSample((cur) => (cur?.voice === voice ? null : cur));
      // The episode in the little player waits where it was.
      pauseEpisode();
      await audio.play().catch(() => { throw new Error(FAILED); });
      if (press.current === mine) setSample({ voice, state: "playing" });
    } catch (e) {
      if (press.current === mine) setSample({ voice, state: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
  const buttonText = (voice: string) =>
    sample?.voice === voice && sample.state === "loading" ? "Loading…" : sample?.voice === voice && sample.state === "playing" ? "■ Stop" : "▶ Hear";
  return { sample, hear, buttonText };
}
