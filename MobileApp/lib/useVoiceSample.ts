import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { File, Paths } from "expo-file-system";
import { useCallback, useEffect, useRef, useState } from "react";
import { creatorApi } from "./api";
import { isDemoToken } from "./demo";

/** Plays a short sample of a host voice, fetching each voice once per screen. */
export function useVoiceSample(token: string | null) {
  const player = useAudioPlayer(null);
  const status = useAudioPlayerStatus(player);
  const clips = useRef(new Map<string, string>());
  const [loading, setLoading] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status.didJustFinish) setPlaying(null);
  }, [status.didJustFinish]);

  const hear = useCallback(
    async (voice: string, name: string) => {
      if (!token || loading) return;
      setError(null);
      if (playing === voice) {
        player.pause();
        setPlaying(null);
        return;
      }
      let uri = clips.current.get(voice);
      if (!uri) {
        setLoading(voice);
        try {
          const { audio_base64 } = await creatorApi.previewVoice(token, voice, name);
          const file = new File(Paths.cache, `voice-${voice.replace(/[^A-Za-z0-9_-]/g, "_")}.mp3`);
          if (file.exists) file.delete();
          file.write(audio_base64, { encoding: "base64" });
          uri = file.uri;
          clips.current.set(voice, uri);
        } catch (e) {
          setError(e instanceof Error ? e.message : "That voice didn't play. Try again.");
          return;
        } finally {
          setLoading(null);
        }
      }
      player.replace({ uri });
      player.play();
      setPlaying(voice);
    },
    [token, loading, playing, player],
  );

  return { hear, loading, playing, error, available: !!token && !isDemoToken(token) };
}
