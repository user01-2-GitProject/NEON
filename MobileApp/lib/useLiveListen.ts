import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { absoluteUrl, type LiveBumper, type LiveTurn } from "./api";
import { isDemoToken } from "./demo";
import { FILL_DELAY_MS, listenStartSeq, nextAudible, pickBumper, shouldFill } from "./live-audio";
import { usePlayer } from "./player";

// Plays a Live Show's spoken turns one after another as they arrive. Uses its
// own audio player so an episode can resume afterwards; the episode is paused
// when listening starts. On the NEON Live channel, `bumpers` (station IDs and
// show promos) fill the gap when the next line isn't out yet, instead of
// dead air.
export function useLiveListen(turns: LiveTurn[], token: string | null, bumpers: LiveBumper[] = []) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const episode = usePlayer();
  const [listening, setListening] = useState(false);
  const [nowPlaying, setNowPlaying] = useState<LiveTurn | null>(null);
  const [fillerPlaying, setFillerPlaying] = useState(false);
  const lastPlayed = useRef(0);
  const busy = useRef(false);
  const fillers = useRef(0);
  const bumperIndex = useRef(0);

  const play = useCallback(
    (url: string) => {
      busy.current = true;
      // Non-channel rooms need the caller's token to fetch audio.
      const headers: Record<string, string> | undefined =
        token && !isDemoToken(token) ? { Authorization: `Bearer ${token}` } : undefined;
      player.replace({ uri: absoluteUrl(url), headers });
      player.play();
    },
    [player, token],
  );

  const playTurn = useCallback(
    (turn: LiveTurn) => {
      if (!turn.audio_url) return;
      lastPlayed.current = turn.seq;
      fillers.current = 0;
      setFillerPlaying(false);
      setNowPlaying(turn);
      play(turn.audio_url);
    },
    [play],
  );

  // Advance when a clip ends, or when new turns arrive while idle. With
  // nothing to play, wait a moment, then fill with a bumper.
  useEffect(() => {
    if (!listening) return;
    if (busy.current && !status.didJustFinish) return;
    busy.current = false;
    const next = nextAudible(turns, lastPlayed.current);
    if (next) {
      playTurn(next);
      return;
    }
    setNowPlaying(null);
    setFillerPlaying(false);
    if (!shouldFill(bumpers.length, fillers.current)) return;
    const timer = setTimeout(() => {
      const bumper = pickBumper(bumpers, bumperIndex.current);
      if (!bumper || busy.current) return;
      bumperIndex.current += 1;
      fillers.current += 1;
      setFillerPlaying(true);
      play(bumper.audio_url);
    }, FILL_DELAY_MS);
    return () => clearTimeout(timer);
  }, [listening, turns, status.didJustFinish, playTurn, play, bumpers]);

  const start = useCallback(() => {
    if (episode.playing) episode.pause();
    lastPlayed.current = listenStartSeq(turns);
    busy.current = false;
    fillers.current = 0;
    setListening(true);
  }, [episode, turns]);

  const stop = useCallback(() => {
    setListening(false);
    setNowPlaying(null);
    setFillerPlaying(false);
    busy.current = false;
    try {
      player.pause();
    } catch {}
  }, [player]);

  // Leaving the screen stops the room's audio.
  useEffect(() => () => {
    try {
      player.pause();
    } catch {}
  }, [player]);

  return { listening, nowPlaying, fillerPlaying, start, stop };
}
