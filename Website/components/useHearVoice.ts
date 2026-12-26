"use client";

import { useRef, useState } from "react";
import { pauseEpisode } from "@/lib/player-store";
import { voiceSampleLine } from "@/lib/preview";

export type VoiceSample = { voice: string; state: "loading" | "playing" | "error"; message?: string } | null;

/** Plays a short sample of any voice through /api/preview; a second tap on the playing voice stops it. */
export function useHearVoice() {
  const [sample, setSample] = useState<VoiceSample>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const clips = useRef(new Map<string, string>());
  async function hear(voice: string, label: string) {
    audioRef.current?.pause();
    if (sample?.voice === voice && sample.state === "playing") return setSample(null);
    let url = clips.current.get(voice);
    try {
      if (!url) {
        setSample({ voice, state: "loading" });
        const res = await fetch("/api/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ voice, script: voiceSampleLine(label) }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || typeof data.audio_base64 !== "string") throw new Error(data.error || "That voice didn't play. Try again.");
        const bytes = Uint8Array.from(atob(data.audio_base64), (c) => c.charCodeAt(0));
        url = URL.createObjectURL(new Blob([bytes], { type: data.content_type || "audio/mpeg" }));
        clips.current.set(voice, url);
      }
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setSample((cur) => (cur?.voice === voice ? null : cur));
      setSample({ voice, state: "playing" });
      pauseEpisode();
      await audio.play();
    } catch (e) {
      setSample({ voice, state: "error", message: e instanceof Error ? e.message : String(e) });
    }
  }
  const buttonText = (voice: string) =>
    sample?.voice === voice && sample.state === "loading" ? "Loading…" : sample?.voice === voice && sample.state === "playing" ? "■ Stop" : "▶ Hear";
  return { sample, hear, buttonText };
}
