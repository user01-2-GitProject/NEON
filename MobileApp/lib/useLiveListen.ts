import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { absoluteUrl, type LiveTurn } from "./api";
import { isDemoToken } from "./demo";
import { isLiveAudioPath, listenStartSeq, nextAudible } from "./live-audio";
import { usePlayer } from "./player";

// Plays a Live Show's spoken turns one after another as they arrive. Uses its
// own audio player so an episode can resume afterwards; the episode is paused
// when listening starts.
export function useLiveListen(turns: LiveTurn[], token: string | null) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const episode = usePlayer();
  const [listening, setListening] = useState(false);
  const [nowPlaying, setNowPlaying] = useState<LiveTurn | null>(null);
  const playable = useMemo(
    () => turns.filter((turn) => turn.audio_url && (isDemoToken(token) || isLiveAudioPath(turn.audio_url))),
    [turns, token],
  );
  const lastPlayed = useRef(0);
  const busy = useRef(false);

  const playTurn = useCallback(
    (turn: LiveTurn) => {
      if (!turn.audio_url) return;
      busy.current = true;
      lastPlayed.current = turn.seq;
      setNowPlaying(turn);
      // Non-channel rooms need the caller's token to fetch audio.
      const headers: Record<string, string> | undefined =
        token && !isDemoToken(token) ? { Authorization: `Bearer ${token}` } : undefined;
      player.replace({ uri: absoluteUrl(turn.audio_url), headers });
      player.play();
    },
    [player, token],
  );

  // Advance when a clip ends, or when new turns arrive while idle.
  useEffect(() => {
    if (!listening) return;
    if (busy.current && !status.didJustFinish) return;
    busy.current = false;
    const next = nextAudible(playable, lastPlayed.current);
    if (next) playTurn(next);
    else setNowPlaying(null);
  }, [listening, playable, status.didJustFinish, playTurn]);

  const start = useCallback(() => {
    if (episode.playing) episode.pause();
    lastPlayed.current = listenStartSeq(playable);
    busy.current = false;
    setListening(true);
  }, [episode, playable]);

  const stop = useCallback(() => {
    setListening(false);
    setNowPlaying(null);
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

  return { listening, nowPlaying, start, stop };
}
