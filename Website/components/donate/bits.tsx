"use client";
import { useEffect, useRef, useState } from "react";

export function Steps({ at }: { at: number }) {
  return (
    <ol className="vd-steps">
      {["Agree", "Record", "Listen"].map((s, i) => (
        <li key={s} className={i + 1 === at ? "on" : i + 1 < at ? "done" : undefined} aria-current={i + 1 === at ? "step" : undefined}><b>{i + 1}</b> {s}</li>
      ))}
    </ol>
  );
}

/** Bars to look at. Always the same ones for the same voice. */
export function Wave({ of, bars = 40 }: { of: string; bars?: number }) {
  const seed = [...of].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 997, 7) / 100;
  return (
    <span className="vd-wave" aria-hidden="true">
      {Array.from({ length: bars }, (_, i) => (
        <i key={i} style={{ height: `${Math.round(18 + 72 * Math.abs(Math.sin(i * 0.7 + seed) * Math.sin(i * 0.23 + seed * 2)))}%` }} />
      ))}
    </span>
  );
}

let playing: { audio: HTMLAudioElement; stopped: () => void } | null = null;
const hush = () => {
  playing?.audio.pause();
  playing?.stopped();
  playing = null;
};

/** Plays one of NEON's sounds. Only one at a time. */
export function Play({ src, label }: { src: string; label: string }) {
  const [state, setState] = useState<"" | "loading" | "playing" | "error">("");
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
      hush();
    };
  }, []);
  async function press() {
    if (state === "playing") return hush();
    hush();
    setState("loading");
    try {
      const res = await fetch(src, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      const stopped = () => {
        URL.revokeObjectURL(url);
        if (here.current) setState("");
      };
      audio.onended = hush;
      await audio.play();
      if (!here.current) return void audio.pause();
      playing = { audio, stopped };
      setState("playing");
    } catch {
      if (here.current) setState("error");
    }
  }
  return (
    <button type="button" className="vd-play" aria-label={`${state === "playing" ? "Stop" : "Play"} ${label}`} title={state === "error" ? "It couldn't be played. Try again." : undefined} aria-busy={state === "loading"} onClick={() => void press()}>
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true"><path d={state === "playing" ? "M6 5h12v14H6z" : "M7 4l14 8-14 8z"} /></svg>
    </button>
  );
}

export function Player({ src, title, sub }: { src: string; title: string; sub: string }) {
  return (
    <div className="vd-player">
      <Play src={src} label={title} />
      <div><b>{title}</b><span>{sub}</span><Wave of={src} bars={44} /></div>
    </div>
  );
}

/** Sends something to the donation routes. The answer, or an error in plain words. */
export async function send<T>(body: Record<string, unknown> | Uint8Array, path = ""): Promise<T> {
  const sound = body instanceof Uint8Array;
  let res: Response;
  try {
    res = await fetch(`/api/voice-donations${path}`, {
      method: "POST",
      headers: { "Content-Type": sound ? "audio/wav" : "application/json" },
      body: sound ? new Blob([new Uint8Array(body)]) : JSON.stringify(body),
    });
  } catch {
    throw new Error("We couldn't reach NEON. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error ?? "Something went wrong on our side. Try again in a minute.");
  return data;
}

export const Oops = ({ children }: { children: string | null }) => (children ? <p className="vd-oops" role="alert">{children}</p> : null);
