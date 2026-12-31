import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { absoluteUrl, episodeArtUrl, type FeedEpisode } from "./api";
import { useDownloads } from "./downloads";
import { forgetPlace, readPlace, savePlace } from "./saved-place";
import { fetchStation, songPlace } from "./station";
import { fetchUpNext, type QueuedEpisode } from "./up-next";

// v1 player: expo-audio with background playback AND lock-screen "Now Playing"
// controls — title + show on the lock screen / notification, with working
// play / pause / seek. expo-audio is a built-in Expo module, so these controls
// run in Expo Go with no dev client required.
//
// One source of sound for everything that lasts: episodes, what's up next, and
// NEON Live. The bar above the bottom buttons (components/PlayerBar.tsx) draws it.
type PlayerState = {
  current: FeedEpisode | null;
  playing: boolean;
  play: (episode: FeedEpisode) => void;
  toggle: () => void;
  pause: () => void;
  resume: () => void;
  /** Seconds; both are 0 until the audio loads. */
  currentTime: number;
  duration: number;
  /** Seek relative to the current position (negative = back). Also what the lock-screen skip buttons do. */
  seekBy: (seconds: number) => void;
  /** Jump to an absolute position in seconds. */
  seekTo: (seconds: number) => void;
  /** Playback speed (1 = normal). */
  rate: number;
  setRate: (rate: number) => void;
  /** Stop and clear the current episode (hides the mini-player). */
  stop: () => void;
  /** What plays after this episode, by itself. */
  queue: QueuedEpisode[];
  /** Set while the player is on NEON Live. `on` lights the ON AIR sign: only while a song is really on. */
  station: { on: boolean; dj: string | null; title: string } | null;
  /** Tune in to NEON Live, or pause it. Coming back joins it where it is by then. */
  toggleStation: () => void;
  /** How the bar looks. Kept here because several screens draw it. */
  panel: { open: boolean; list: boolean };
  setPanel: (change: Partial<{ open: boolean; list: boolean }>) => void;
};

export const PlayerContext = createContext<PlayerState | null>(null);

// Metadata shown on the lock screen / Now Playing. Album carries the network
// name; artwork is the show's image when the server provides one.
function lockMetadata(episode: FeedEpisode) {
  const art = episodeArtUrl(episode);
  return {
    title: episode.title,
    artist: episode.show_title,
    albumTitle: "NEON",
    ...(art ? { artworkUrl: absoluteUrl(art) } : {}),
  };
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<FeedEpisode | null>(null);
  const [rate, setRateState] = useState(1);
  const { localUri } = useDownloads();
  const lockActive = useRef(false);

  useEffect(() => {
    // `interruptionMode: "doNotMix"` is required for the OS to attach the
    // lock-screen controls to this player (per expo-audio docs).
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() => {});
    return () => {
      try {
        player.setActiveForLockScreen(false);
      } catch {}
    };
  }, [player]);

  const [queue, setQueue] = useState<QueuedEpisode[]>([]);
  const [station, setStation] = useState<PlayerState["station"]>(null);
  const [panel, setPanelState] = useState({ open: false, list: true });
  const setPanel = useCallback((change: Partial<typeof panel>) => setPanelState((now) => ({ ...now, ...change })), []);
  // Brought back from last time: the place is known, but nothing is loaded yet.
  const [held, setHeld] = useState<{ at: number; duration: number } | null>(null);
  // Which thing was asked for last. An answer for an earlier one is dropped.
  const turn = useRef(0);
  // Where to jump once the sound knows its length.
  const jump = useRef<{ at: number; tries: number } | null>(null);
  const signOff = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback((uri: string, speed: number, at: number) => {
    jump.current = at > 1 ? { at, tries: 0 } : null;
    player.replace({ uri });
    try {
      player.setPlaybackRate(speed);
    } catch {}
    player.play();
  }, [player]);

  // Register this player with the OS Now Playing / remote command center so the
  // lock screen shows what's on and its play/pause/seek buttons drive it.
  const showOnLockScreen = useCallback((metadata: ReturnType<typeof lockMetadata>, canSeek: boolean) => {
    try {
      player.setActiveForLockScreen(true, metadata, { showSeekForward: canSeek, showSeekBackward: canSeek });
      lockActive.current = true;
    } catch {}
  }, [player]);

  // Prefer a downloaded copy (works offline); fall back to streaming the remote audio_url.
  const play = useCallback(
    (episode: FeedEpisode) => {
      const uri = localUri(episode.id) ?? (episode.audio_url ? absoluteUrl(episode.audio_url) : null);
      if (!uri) return;
      const mine = ++turn.current;
      clearTimeout(signOff.current);
      load(uri, rate, held && current?.id === episode.id ? held.at : 0);
      setHeld(null);
      setStation(null);
      setCurrent(episode);
      // Picked from the queue? Then the rest of the queue still stands.
      setQueue((waiting) => {
        const place = waiting.findIndex((next) => next.id === episode.id);
        return place < 0 ? [] : waiting.slice(place + 1);
      });
      showOnLockScreen(lockMetadata(episode), true);
      void fetchUpNext(episode).then((next) => {
        if (mine === turn.current && next.length) setQueue(next);
      });
    },
    [load, localUri, rate, held, current, showOnLockScreen],
  );

  // Join the song that's on this second, and light the sign for as long as it lasts.
  const tune = useCallback(async () => {
    const mine = ++turn.current;
    clearTimeout(signOff.current);
    try {
      const asked = Date.now();
      const now = await fetchStation();
      if (mine !== turn.current) return;
      const place = songPlace(now);
      if (!now.on || place === null) {
        player.pause();
        setStation({ on: false, dj: null, title: "Off the air right now" });
        return;
      }
      load(absoluteUrl(now.now.src), 1, place + (Date.now() - asked) / 1000);
      setStation({ on: true, dj: now.dj, title: now.now.title });
      showOnLockScreen({ title: now.now.title, artist: now.dj ? `NEON Live with ${now.dj}` : "NEON Live", albumTitle: "NEON" }, false);
      signOff.current = setTimeout(() => setStation((was) => was && { ...was, on: false }), (now.now.seconds - place + 10) * 1000);
    } catch {
      if (mine === turn.current) setStation({ on: false, dj: null, title: "We couldn't tune in" });
    }
  }, [load, player, showOnLockScreen]);

  const toggleStation = useCallback(() => {
    if (station && status.playing) return player.pause();
    if (!station) {
      player.pause();
      setHeld(null);
      setCurrent(null);
      setQueue([]);
      setStation({ on: false, dj: null, title: "Tuning in" });
    }
    void tune();
  }, [player, station, status.playing, tune]);

  // The end: the station's next song, or the next episode, or nothing.
  const ended = useRef(false);
  useEffect(() => {
    if (!status.didJustFinish) {
      ended.current = false;
      return;
    }
    if (ended.current) return;
    ended.current = true;
    if (station) void tune();
    else if (queue[0]) play(queue[0]);
    else forgetPlace();
  }, [status.didJustFinish, station, queue, tune, play]);

  // A new file takes a moment before it accepts a place, so ask until it's there.
  useEffect(() => {
    const to = jump.current;
    if (!to || !(status.duration > 0)) return;
    if (Math.abs(status.currentTime - to.at) < 3 || to.tries >= 5) {
      jump.current = null;
      return;
    }
    to.tries += 1;
    player.seekTo(to.at).catch(() => {});
  }, [player, status.currentTime, status.duration]);

  // Note the place every ten seconds and at each pause.
  const tenth = Math.floor((status.currentTime || 0) / 10);
  const latest = useRef({ at: 0, duration: 0 });
  latest.current = { at: status.currentTime, duration: status.duration };
  useEffect(() => {
    const { at, duration } = latest.current;
    if (current && !held && !jump.current && at > 0 && duration > 0 && at < duration - 1) savePlace({ episode: current, at, duration });
  }, [current, held, status.playing, tenth]);

  useEffect(() => {
    void readPlace().then((saved) => {
      if (!saved || turn.current) return;
      setCurrent(saved.episode);
      setHeld({ at: saved.at, duration: saved.duration });
      void fetchUpNext(saved.episode).then((next) => {
        if (!turn.current) setQueue(next);
      });
    });
    return () => clearTimeout(signOff.current);
  }, []);

  // Keep the lock-screen text in sync when the current episode changes.
  useEffect(() => {
    if (current && lockActive.current) {
      try {
        player.updateLockScreenMetadata(lockMetadata(current));
      } catch {}
    }
  }, [current, player]);

  const pause = useCallback(() => player.pause(), [player]);
  const resume = useCallback(() => {
    if (station) void tune();
    else if (held && current) play(current);
    else player.play();
  }, [current, held, play, player, station, tune]);
  const toggle = useCallback(() => {
    if (status.playing) player.pause();
    else resume();
  }, [player, resume, status.playing]);

  const currentTime = held ? held.at : (status.currentTime ?? 0);
  const duration = held ? held.duration : (status.duration ?? 0);
  const seekTo = useCallback(
    (seconds: number) => {
      const to = Math.max(0, seconds);
      if (held) setHeld({ ...held, at: Math.min(to, held.duration || to) });
      else player.seekTo(to).catch(() => {});
    },
    [held, player],
  );
  const seekBy = useCallback((seconds: number) => seekTo(currentTime + seconds), [currentTime, seekTo]);

  const setRate = useCallback(
    (next: number) => {
      setRateState(next);
      try {
        player.setPlaybackRate(next);
      } catch {}
    },
    [player],
  );

  const stop = useCallback(() => {
    player.pause();
    try {
      player.setActiveForLockScreen(false);
    } catch {}
    lockActive.current = false;
    turn.current += 1;
    clearTimeout(signOff.current);
    forgetPlace();
    setHeld(null);
    setQueue([]);
    setStation(null);
    setCurrent(null);
  }, [player]);

  return (
    <PlayerContext.Provider value={{
        current,
        playing: status.playing,
        play,
        toggle,
        pause,
        resume,
        currentTime,
        duration,
        seekBy,
        seekTo,
        rate,
        setRate,
        stop,
        queue,
        station,
        toggleStation,
        panel,
        setPanel,
      }}>
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerState {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside PlayerProvider");
  return ctx;
}
