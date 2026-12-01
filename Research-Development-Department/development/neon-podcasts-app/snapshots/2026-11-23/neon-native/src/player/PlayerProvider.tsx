import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { isPlayed, loadProgress, markPlayed, resumePosition, saveProgress, type Progress } from "../lib/progress";
import type { Episode, Show } from "../lib/types";

export const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;

type Current = { episode: Episode; show: Show };

type PlayerApi = {
  current: Current | null;
  playing: boolean;
  buffering: boolean;
  position: number; // seconds
  duration: number; // seconds
  speed: number;
  progress: Record<string, Progress>;
  play: (episode: Episode, show: Show) => void;
  toggle: () => void;
  seekBy: (seconds: number) => void;
  seekTo: (seconds: number) => void;
  cycleSpeed: () => void;
};

const PlayerContext = createContext<PlayerApi | null>(null);

export function PlayerProvider({ children }: { children: ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const [current, setCurrent] = useState<Current | null>(null);
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState<Record<string, Progress>>({});
  const currentRef = useRef<Current | null>(null);
  const statusRef = useRef(status);
  const progressRef = useRef(progress);
  const lastSaved = useRef(0);
  const wasPlaying = useRef(false);
  const switching = useRef(false);
  const sequence = useRef(0);
  const finished = useRef<string | null>(null);
  useEffect(() => {
    statusRef.current = status;
    progressRef.current = progress;
  }, [status, progress]);

  useEffect(() => {
    let active = true;
    loadProgress().then((saved) => {
      if (active) setProgress((latest) => ({ ...saved, ...latest }));
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const persist = useCallback((episode: Episode, position: number, duration: number) => {
    if (!Number.isFinite(position) || position < 0) return;
    lastSaved.current = Date.now();
    saveProgress(episode.id, position, duration).then((entry) => {
      setProgress((all) => ({ ...all, [episode.id]: entry }));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    const episode = currentRef.current?.episode;
    if (!episode || switching.current) return;
    const duration = status.duration || episode.durationSeconds || 0;
    if (status.didJustFinish && finished.current !== episode.id) {
      finished.current = episode.id;
      wasPlaying.current = false;
      markPlayed(episode.id, duration).then((entry) => {
        setProgress((all) => ({ ...all, [episode.id]: entry }));
      }).catch(() => {});
      return;
    }
    if (finished.current === episode.id) return;
    if (status.playing && Date.now() - lastSaved.current >= 10_000) {
      persist(episode, status.currentTime, duration);
    } else if (wasPlaying.current && !status.playing && status.isLoaded) {
      persist(episode, status.currentTime, duration);
    }
    wasPlaying.current = status.playing;
  }, [status.currentTime, status.duration, status.playing, status.didJustFinish, status.isLoaded, current, persist]);

  useEffect(() => {
    // Keep playing with the screen off / app in background; take audio focus like a podcast app.
    setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: "doNotMix",
    }).catch(() => {});
  }, []);

  const play = useCallback(
    (episode: Episode, show: Show) => {
      if (currentRef.current?.episode.id === episode.id && !switching.current) {
        finished.current = null;
        player.play();
        return;
      }
      const token = ++sequence.current;
      const previous = currentRef.current?.episode;
      if (previous && !switching.current && finished.current !== previous.id) {
        const snapshot = statusRef.current;
        persist(previous, snapshot.currentTime, snapshot.duration || previous.durationSeconds || 0);
      }
      switching.current = true;
      player.pause();
      void (async () => {
        let saved: Record<string, Progress>;
        try {
          saved = await loadProgress();
        } catch {
          saved = progressRef.current;
        }
        if (token !== sequence.current) return;
        const entry = progressRef.current[episode.id] ?? saved[episode.id];
        const start = isPlayed(entry, episode.durationSeconds || 0) ? 0 : resumePosition(entry);
        currentRef.current = { episode, show };
        setCurrent({ episode, show });
        finished.current = null;
        lastSaved.current = Date.now();
        wasPlaying.current = false;
        player.replace({ uri: episode.audioUrl });
        player.setPlaybackRate(speed);
        player.setActiveForLockScreen(true, {
          title: episode.title,
          artist: show.title,
          artworkUrl: show.imageUrl ?? undefined,
        });
        if (start > 0) {
          // Wait for the replacement source to load before seeking, and never start a superseded episode.
          await new Promise<void>((resolve) => {
            const subscription = player.addListener("playbackStatusUpdate", (next) => {
              if (next.isLoaded || token !== sequence.current) {
                subscription.remove();
                resolve();
              }
            });
            if (player.currentStatus.isLoaded) {
              subscription.remove();
              resolve();
            }
          });
          if (token !== sequence.current) return;
          try {
            await player.seekTo(start);
          } catch {
            // If the source cannot seek, let normal playback proceed.
          }
        }
        if (token !== sequence.current) return;
        switching.current = false;
        player.play();
      })();
    },
    [player, speed, persist],
  );

  const toggle = useCallback(() => {
    if (!current) return;
    if (status.playing) player.pause();
    else player.play();
  }, [player, status.playing, current]);

  const seekTo = useCallback(
    (seconds: number) => {
      const max = status.duration || current?.episode.durationSeconds || 0;
      player.seekTo(Math.max(0, max ? Math.min(seconds, max) : seconds));
    },
    [player, status.duration, current],
  );

  const seekBy = useCallback((delta: number) => seekTo(status.currentTime + delta), [seekTo, status.currentTime]);

  const cycleSpeed = useCallback(() => {
    const next = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length];
    setSpeed(next);
    player.setPlaybackRate(next);
  }, [player, speed]);

  const value = useMemo<PlayerApi>(
    () => ({
      current,
      playing: status.playing,
      buffering: status.isBuffering,
      position: status.currentTime,
      duration: status.duration || current?.episode.durationSeconds || 0,
      speed,
      progress,
      play,
      toggle,
      seekBy,
      seekTo,
      cycleSpeed,
    }),
    [current, status.playing, status.isBuffering, status.currentTime, status.duration, speed, progress, play, toggle, seekBy, seekTo, cycleSpeed],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerApi {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used inside <PlayerProvider>");
  return ctx;
}

export function formatTime(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
