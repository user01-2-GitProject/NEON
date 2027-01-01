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
//
// It also plays NEON Live (toggleStation), knows what comes next (queue), and
// finds its place again after a reload or on the next visit (restorePlayer).

import { useSyncExternalStore } from "react";
import type { StationNow } from "@/lib/station";
import { correction, cueAt, type StationCue, type StationSlot } from "@/lib/station-clock";

export type Track = { id: string; src: string; title: string; showTitle: string; art: string; seconds?: number | null };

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
  /** What plays after this one. */
  queue: Track[];
  /** Set while the player is on NEON Live. `on` lights the ON AIR sign: only while a song is really on. */
  station: { on: boolean; dj: string | null } | null;
  /** What the station is playing at this place: a song, a DJ, a show or something live. */
  cue: StationCue | null;
  /** It was playing before a reload, and this browser wants a press before it carries on. */
  waiting: boolean;
  /** This episode has just ended, and the player asks if they'd like to send it to a friend.
   * `next` counts down the seconds to the next one; null when nothing follows. */
  ended: { next: number | null } | null;
};

/** How long the player waits before the next episode, with its question on screen. */
export const PAUSE_BEFORE_NEXT = 8;

export const SPEEDS = [1, 1.25, 1.5, 2];
/** Sent on window when an episode starts, so NEON Live can tune out. */
export const EPISODE_PLAY_EVENT = "neon-episode-play";

const IDLE: PlayerState = { track: null, playing: false, loading: false, failed: false, time: 0, duration: 0, speed: 1, onPage: false, queue: [], station: null, cue: null, waiting: false, ended: null };
/** The station's id in the player, where an episode has its own. */
export const STATION = "station";

let state = IDLE;
let audio: HTMLAudioElement | null = null;
/** Whose file the audio element holds. A restored player has none until play is pressed. */
let loaded: string | null = null;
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
  el.addEventListener("timeupdate", () => { if (loaded) set({ time: el.currentTime }); if (loaded === STATION) keepInLine(el); keep(5000); });
  el.addEventListener("loadedmetadata", length);
  el.addEventListener("durationchange", length);
  el.addEventListener("playing", () => { set({ playing: true, loading: false, waiting: false }); keep(); });
  el.addEventListener("waiting", () => set({ loading: true }));
  el.addEventListener("pause", () => { set({ playing: false, loading: false }); keep(); });
  el.addEventListener("ended", () => {
    if (state.station) return onAir?.next ? moveOn(el) : void tune();
    const next = state.queue.length > 0;
    // A locked phone won't start a new sound after a quiet spell, and nobody is looking.
    if (next && document.visibilityState === "hidden") return void playNext();
    set({ playing: false, loading: false, ended: { next: next ? PAUSE_BEFORE_NEXT : null } });
    if (next) countDown();
    forget();
  });
  el.addEventListener("error", () => { if (state.track) set({ playing: false, loading: false, failed: true }); });
  // Any other audio that starts on the page (NEON Live, a preview) takes over.
  // Not video: the spinning official badges and hover covers are silent, and
  // start by themselves as they scroll into view. This element is never in the
  // document, so its own play event isn't seen here.
  document.addEventListener("play", (event) => { if ((event.target as Element).tagName === "AUDIO") el.pause(); }, true);
  if ("mediaSession" in navigator) try { navigator.mediaSession.setActionHandler("nexttrack", () => { playNext(); }); } catch { /* older browsers don't know it */ }
  return el;
}

/** The lock screen would otherwise name whichever page is open. */
function nameOnLockScreen(track: Track) {
  if (!("mediaSession" in navigator) || typeof MediaMetadata === "undefined") return;
  navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.showTitle, artwork: [{ src: track.art }] });
}

function start(el: HTMLAudioElement) {
  document.querySelectorAll("audio").forEach((other) => other.pause());
  window.dispatchEvent(new Event(EPISODE_PLAY_EVENT));
  clearTimeout(countTimer);
  set({ loading: true, failed: false, ended: null });
  el.play().catch((err: unknown) => {
    const name = (err as { name?: string })?.name;
    // Paused, or another episode was picked, before this one got going.
    if (name === "AbortError") return;
    set(name === "NotAllowedError" ? { loading: false, playing: false, waiting: true } : { loading: false, playing: false, failed: true });
  });
}

/** Play this episode, or pause it if it's the one already playing. A shared
 * link can ask for a place (?t=83): `from` is where a first play begins. */
export function toggleEpisode(track: Track, from = 0) {
  const el = element();
  if (loaded === track.id) {
    if (!el.paused) return el.pause();
    if (el.error) {
      // A failed load stays failed until it's loaded again; keep the place.
      const at = state.time;
      el.load();
      el.currentTime = at;
    }
  } else {
    // Brought back after a reload: carry on from there.
    const at = state.track?.id === track.id ? state.time : from;
    quiet();
    loaded = track.id;
    el.src = taggedSrc(track.src);
    // Loading a new file resets the speed to the default, so set both.
    el.defaultPlaybackRate = el.playbackRate = state.speed;
    // Picked from the queue? Then the rest of the queue still stands.
    const place = state.queue.findIndex((next) => next.id === track.id);
    set({ track, playing: false, waiting: false, station: null, cue: null, time: at, duration: 0, queue: place < 0 ? [] : state.queue.slice(place + 1) });
    if (at > 0) {
      el.currentTime = at;
      // Some browsers only accept a place once they know the length.
      el.addEventListener("loadedmetadata", () => { if (loaded === track.id && el.currentTime < at - 1) el.currentTime = at; }, { once: true });
    }
    nameOnLockScreen(track);
    void fillQueue(track.id);
  }
  start(el);
}

let countTimer: ReturnType<typeof setTimeout> | undefined;

function countDown() {
  countTimer = setTimeout(() => {
    const left = state.ended?.next;
    if (!left) return;
    if (left <= 1) return void playNext();
    set({ ended: { next: left - 1 } });
    countDown();
  }, 1000);
}

/** They're busy with the question (sharing, say): stay on this episode until they pick something. */
export function holdNext() {
  clearTimeout(countTimer);
  if (state.ended) set({ ended: { next: null } });
}

/** Ask what comes after this episode. Without an answer the player just stops at the end. */
async function fillQueue(id: string) {
  try {
    const res = await fetch(`/api/episodes/${id}/queue`);
    if (!res.ok) return;
    const { episodes } = (await res.json()) as { episodes: Track[] };
    if (state.track?.id === id) set({ queue: episodes });
  } catch { /* offline, or an episode only its maker can hear */ }
}

/** Play the next episode in the queue. False when there is none. */
export function playNext(): boolean {
  const next = state.queue[0];
  if (next) toggleEpisode(next);
  return Boolean(next);
}

let signTimer: ReturnType<typeof setTimeout> | undefined;
const quiet = () => clearTimeout(signTimer);

/** Tune in to NEON Live, or pause it. Coming back joins it where it is by then. */
export function toggleStation() {
  const el = element();
  if (state.station && !el.paused) return el.pause();
  const track: Track = { id: STATION, src: "", title: "Tuning in", showTitle: "NEON Live", art: "/embed-files/live.jpg" };
  if (!state.station) {
    el.pause();
    loaded = null;
    onAir = null;
    clearTimeout(countTimer);
    set({ track, station: { on: false, dj: null }, cue: null, ended: null, queue: [], playing: false, failed: false, waiting: false, time: 0, duration: 0 });
    // Said now, while the browser still counts the tap: the song's address comes a moment later.
    el.removeAttribute("src");
    el.play()?.catch(() => {});
  }
  set({ loading: true });
  void tune();
}

// What the station is playing and what follows, by the website's clock. `ahead`
// is how far that clock is in front of this one, from the quickest answer so far.
let onAir: { slot: StationSlot; next: StationSlot | null; ahead: number; trip: number; asked: number; jumped: number; lag: number } | null = null;
const ASK_AGAIN = 60_000;
const stationTime = () => Date.now() + (onAir?.ahead ?? 0);
/** Where in its file the station is right now. */
const due = () => (onAir ? (stationTime() - Date.parse(onAir.slot.started_at)) / 1000 : 0);

/** Ask what's on. What's on comes from lib/station.ts. */
async function ask() {
  const sent = Date.now();
  const now = (await (await fetch("/embed/live/now", { cache: "no-store" })).json()) as StationNow;
  const back = Date.now();
  if (!now.on) return null;
  const { title, src, seconds, started_at } = now.now;
  const slot: StationSlot = {
    src, seconds, started_at,
    until: now.now.until ?? new Date(Date.parse(started_at) + seconds * 1000).toISOString(),
    cues: now.now.cues ?? [{ at: 0, title, by: null, dj: now.dj, kind: "song" }],
  };
  // The answer was written about halfway through the wait for it.
  return { slot, next: now.next ?? null, ahead: Date.parse(now.at) - (sent + back) / 2, trip: back - sent };
}

/** Join the station where it is this second. */
async function tune() {
  const el = element();
  quiet();
  try {
    const now = await ask();
    if (!state.station || !state.track) return;
    onAir = now && { ...now, asked: Date.now(), jumped: 0, lag: onAir?.lag ?? 0 };
    if (!onAir || due() >= onAir.slot.seconds) {
      onAir = null;
      el.pause();
      return set({ station: { on: false, dj: null }, cue: null, playing: false, loading: false, track: { ...state.track, title: "Off the air right now" } });
    }
    put(el);
  } catch {
    if (state.station) set({ station: { on: false, dj: null }, cue: null, playing: false, loading: false, failed: true });
  }
}

/** Load the station's file and start where the clock says. */
function put(el: HTMLAudioElement) {
  if (!onAir || !state.track) return;
  const mine = onAir.slot;
  quiet();
  loaded = STATION;
  el.src = mine.src;
  el.defaultPlaybackRate = el.playbackRate = 1;
  el.addEventListener("loadedmetadata", () => {
    const at = due() + (onAir?.lag ?? 0);
    if (loaded === STATION && onAir?.slot === mine && at > 0.3 && at < el.duration) { onAir.jumped = Date.now(); el.currentTime = at; }
  }, { once: true });
  name(due());
  // The sign goes out by the station's own clock, unless something else is on by then.
  signTimer = setTimeout(() => { if (state.station) set({ station: { ...state.station, on: false } }); }, Date.parse(mine.until) - stationTime() + 10_000);
  start(el);
}

/** Say what's on at this place in the file. */
function name(at: number) {
  const cue = onAir && cueAt(onAir.slot, at);
  if (!cue || !state.track || (cue === state.cue && state.station?.on)) return;
  const track = { ...state.track, title: cue.title };
  set({ track, cue, station: { on: true, dj: cue.dj } });
  nameOnLockScreen({ ...track, showTitle: cue.dj ? `NEON Live with ${cue.dj}` : "NEON Live" });
}

/** Go to what follows without asking first, while there is still sound: a locked
 * phone lets a page carry on, but may not let it start again. */
function moveOn(el: HTMLAudioElement) {
  if (!onAir?.next) return void tune();
  // Ask what follows in a few seconds, when the website has moved on as well.
  onAir = { ...onAir, slot: onAir.next, next: null, jumped: 0, asked: Date.now() - ASK_AGAIN + 3000 };
  put(el);
}

/** Find out what comes next, and whether anything live has been put in. */
async function lookAhead() {
  if (!onAir) return;
  onAir.asked = Date.now();
  const now = await ask().catch(() => undefined);
  if (!onAir || loaded !== STATION || now === undefined) return;
  if (!now) return void tune();
  const clock = now.trip <= onAir.trip + 30 ? { ahead: now.ahead, trip: now.trip } : {};
  if (now.slot.started_at === onAir.slot.started_at && now.slot.src === onAir.slot.src) {
    // Keep the same cue objects, so nothing is announced twice.
    onAir = { ...onAir, ...clock, next: now.next, slot: { ...onAir.slot, until: now.slot.until } };
  } else if (Date.parse(onAir.slot.until) - stationTime() > 2000) {
    // Something live was put in since we last asked.
    onAir = { ...onAir, ...clock, next: now.next, slot: now.slot, jumped: 0 };
    put(element());
  }
}

/** Runs a few times a second while the station plays: name what's on, move on in
 * time, and pull this player back in line with everyone else's. */
function keepInLine(el: HTMLAudioElement) {
  if (!onAir || el.paused || el.seeking || el.readyState < 3) return;
  if (stationTime() >= Date.parse(onAir.slot.until) - 120) return moveOn(el);
  name(el.currentTime);
  if (Date.now() - onAir.asked > ASK_AGAIN) void lookAhead();
  // Just jumped? Let it settle before judging where it landed.
  if (Date.now() - onAir.jumped < 1200) return;
  const off = el.currentTime - due();
  const { jump, rate } = correction(off);
  if (jump && Date.now() - onAir.jumped > 6000) {
    // It lands late by however long a jump takes here, so aim that much further on next time.
    onAir.lag = Math.min(3, Math.max(0, onAir.lag - off));
    onAir.jumped = Date.now();
    el.currentTime = due() + onAir.lag;
  } else if (el.playbackRate !== rate) el.playbackRate = rate;
}

/** How many seconds this player is ahead of the station's clock, and how unsure
 * it is of that clock. For the test copy's readout. */
export function stationLine(): { off: number; unsure: number } | null {
  if (!onAir || !audio || audio.paused || audio.seeking || loaded !== STATION) return null;
  return { off: audio.currentTime - due(), unsure: onAir.trip / 2000 };
}

export function pauseEpisode() {
  audio?.pause();
}

export function seekEpisode(to: number) {
  if (!state.duration || state.station) return;
  const time = Math.max(0, Math.min(to, state.duration));
  if (audio && loaded) audio.currentTime = time;
  clearTimeout(countTimer);
  set({ time, ended: null });
}

export function cycleSpeed() {
  const speed = SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length];
  if (audio) audio.defaultPlaybackRate = audio.playbackRate = speed;
  set({ speed });
}

/** Stop and put the player away. */
export function closeEpisode() {
  quiet();
  clearTimeout(countTimer);
  loaded = null;
  onAir = null;
  set({ ...IDLE, speed: state.speed });
  forget();
  if (!audio) return;
  audio.pause();
  audio.removeAttribute("src");
  audio.load();
  if ("mediaSession" in navigator) navigator.mediaSession.metadata = null;
}

// The place it was at, kept in this browser only. Two notes: `neon-player` for
// the next visit, and `neon-player-leaving` in this tab, written as a page
// closes, so only the tab that was playing carries on by itself.
const SAVED = "neon-player";
const LEAVING = "neon-player-leaving";
const WEEK = 7 * 86_400_000;
let kept = 0;

/** An episode only its maker can hear leaves no trace on a shared computer. */
const mayKeep = (track: Track) => track.id === STATION || !track.src.startsWith("/api/episodes/") || track.src.includes("feed=");

function keep(every = 0) {
  const now = Date.now();
  if (typeof localStorage === "undefined" || !state.track || now - kept < every) return;
  kept = now;
  if (!mayKeep(state.track)) return;
  const { track, time, duration, speed, playing } = state;
  try { localStorage.setItem(SAVED, JSON.stringify({ track, time, duration, speed, playing, at: now })); } catch { /* storage is off */ }
}

function forget() {
  if (typeof localStorage === "undefined") return;
  try { localStorage.removeItem(SAVED); } catch { /* storage is off */ }
}

/** Put the player back after a reload or on a new visit. It plays on by itself
 * only straight after a reload, where the browser allows it; if the browser
 * wants a press first, the player says so. */
export function restorePlayer() {
  window.addEventListener("pagehide", () => {
    if (!state.playing) return;
    if (audio && !state.station) set({ time: audio.currentTime });
    keep();
    try { sessionStorage.setItem(LEAVING, String(Date.now())); } catch { /* storage is off */ }
  });
  if (state.track) return;
  try {
    const left = Number(sessionStorage.getItem(LEAVING));
    sessionStorage.removeItem(LEAVING);
    const saved = JSON.parse(localStorage.getItem(SAVED) ?? "null") as (Pick<PlayerState, "time" | "duration" | "speed" | "playing"> & { track: Track; at: number }) | null;
    if (!saved?.track?.id || !mayKeep(saved.track) || Date.now() - saved.at > WEEK) return;
    const carryOn = Date.now() - left < 30_000;
    // Still playing in another tab: leave it to that one.
    if (!carryOn && saved.playing && Date.now() - saved.at < 15_000) return;
    // A link to a moment of this very episode knows better where to start.
    if (new URLSearchParams(location.search).has("t") && location.pathname.endsWith(saved.track.id)) return;
    if (SPEEDS.includes(saved.speed)) set({ speed: saved.speed });
    if (saved.track.id === STATION) return carryOn ? toggleStation() : undefined;
    set({ track: saved.track, time: Number(saved.time) || 0, duration: Number(saved.duration) || 0 });
    if (carryOn) toggleEpisode(saved.track);
    else void fillQueue(saved.track.id);
  } catch { /* nothing usable was kept */ }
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
