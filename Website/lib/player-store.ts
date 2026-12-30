"use client";

// The one podcast player for the whole website (jimmy, 2026-12-26: "we need to
// be able to keep scrolling while a podcast plays"). The audio used to live
// inside the episode page, so opening any other page threw it away mid-sentence
// and lost the listener's place. It lives here instead, outside every page:
// pages draw controls for it (EpisodePlayer, EpisodeAudio) and MiniPlayer keeps
// controls on screen everywhere else.
//
// The audio loads only when someone presses play, so a page view never counts
// as a play (lib/plays.ts).

import { useSyncExternalStore } from "react";

export type Track = { id: string; src: string; title: string; showTitle: string; art: string };

export type PlayerState = {
  track: Track | null;
  playing: boolean;
  loading: boolean;
  failed: boolean;
  time: number;
  duration: number;
  speed: number;
  /** The page is already showing this episode's own controls. */
  onPage: boolean;
};

export const SPEEDS = [1, 1.25, 1.5, 2];
/** Sent on window when an episode starts, so NEON Live can tune out. */
export const EPISODE_PLAY_EVENT = "neon-episode-play";

const IDLE: PlayerState = { track: null, playing: false, loading: false, failed: false, time: 0, duration: 0, speed: 1, onPage: false };

let state = IDLE;
let audio: HTMLAudioElement | null = null;
const listeners = new Set<() => void>();
const visibleControls = new Map<object, string>();

function set(change: Partial<PlayerState>) {
  const next = { ...state, ...change };
  next.onPage = next.track !== null && [...visibleControls.values()].includes(next.track.id);
  if ((Object.keys(next) as (keyof PlayerState)[]).every((key) => next[key] === state[key])) return;
  state = next;
  listeners.forEach((listener) => listener());
}

/** Tag the NEON player's own fetches so the play counter credits the website. */
export function taggedSrc(src: string): string {
  try {
    const url = new URL(src, "http://neon.local");
    url.searchParams.set("src", "web");
    return src.startsWith("/") ? `${url.pathname}${url.search}` : url.href;
  } catch {
    return src;
  }
}

function element(): HTMLAudioElement {
  if (audio) return audio;
  const el = new Audio();
  audio = el;
  el.preload = "none";
  const length = () => set({ duration: Number.isFinite(el.duration) ? el.duration : 0 });
  el.addEventListener("timeupdate", () => set({ time: el.currentTime }));
  el.addEventListener("loadedmetadata", length);
  el.addEventListener("durationchange", length);
  el.addEventListener("playing", () => set({ playing: true, loading: false }));
  el.addEventListener("waiting", () => set({ loading: true }));
  el.addEventListener("pause", () => set({ playing: false, loading: false }));
  el.addEventListener("ended", () => set({ playing: false, loading: false }));
  el.addEventListener("error", () => { if (state.track) set({ playing: false, loading: false, failed: true }); });
  // Any other audio that starts on the page (NEON Live, a preview) takes over.
  // Not video: the spinning official badges and hover covers are silent, and
  // start by themselves as they scroll into view. This element is never in the
  // document, so its own play event isn't seen here.
  document.addEventListener("play", (event) => { if ((event.target as Element).tagName === "AUDIO") el.pause(); }, true);
  return el;
}

/** Play this episode, or pause it if it's the one already playing. A shared
 * link can ask for a place (?t=83): `from` is where a first play begins. */
export function toggleEpisode(track: Track, from = 0) {
  const el = element();
  if (state.track?.id === track.id) {
    if (!el.paused) return el.pause();
    if (el.error) {
      // A failed load stays failed until it's loaded again; keep the place.
      const at = state.time;
      el.load();
      el.currentTime = at;
    }
  } else {
    el.src = taggedSrc(track.src);
    // Loading a new file resets the speed to the default, so set both.
    el.defaultPlaybackRate = el.playbackRate = state.speed;
    set({ track, playing: false, time: from, duration: 0 });
    if (from > 0) {
      el.currentTime = from;
      // Some browsers only accept a place once they know the length.
      el.addEventListener("loadedmetadata", () => { if (state.track?.id === track.id && el.currentTime < from - 1) el.currentTime = from; }, { once: true });
    }
    // The lock screen would otherwise name whichever page is open.
    if ("mediaSession" in navigator && typeof MediaMetadata !== "undefined") {
      navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.showTitle, artwork: [{ src: track.art }] });
    }
  }
  document.querySelectorAll("audio").forEach((other) => other.pause());
  window.dispatchEvent(new Event(EPISODE_PLAY_EVENT));
  set({ loading: true, failed: false });
  el.play().catch((err: unknown) => {
    // Paused, or another episode was picked, before this one got going.
    if ((err as { name?: string })?.name === "AbortError") return;
    set({ loading: false, playing: false, failed: true });
  });
}

export function pauseEpisode() {
  audio?.pause();
}

export function seekEpisode(to: number) {
  if (!audio || !state.duration) return;
  audio.currentTime = Math.max(0, Math.min(to, state.duration));
  set({ time: audio.currentTime });
}

export function cycleSpeed() {
  const speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
  if (audio) audio.defaultPlaybackRate = audio.playbackRate = speed;
  set({ speed });
}

/** Stop and put the player away. */
export function closeEpisode() {
  set({ ...IDLE, speed: state.speed });
  if (!audio) return;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
}

/** A page's own controls for an episode came into view, or (null) left it. */
export function reportControls(owner: object, episodeId: string | null) {
  if (episodeId) visibleControls.set(owner, episodeId);
  else visibleControls.delete(owner);
  set({});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function playerState(): PlayerState {
  return state;
}

export function usePlayer(): PlayerState {
  return useSyncExternalStore(subscribe, playerState, () => IDLE);
}

/** One episode's view of the player: idle unless it's the one loaded. */
export function useEpisode(id: string): PlayerState {
  const read = () => (state.track?.id === id ? state : IDLE);
  return useSyncExternalStore(subscribe, read, () => IDLE);
}

export function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
