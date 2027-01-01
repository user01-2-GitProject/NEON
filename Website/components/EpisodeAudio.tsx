"use client";

// A small play bar for an episode in a list (show pages, genre pages). It
// drives the one site-wide player, so playback carries on when the page changes.

import { useRef } from "react";
import PlayButton from "@/components/PlayButton";
import { useReportControls } from "@/components/useReportControls";
import { clock, seekEpisode, toggleEpisode, useEpisode, type Track } from "@/lib/player-store";

export default function EpisodeAudio({ track }: { track: Track }) {
  const ref = useRef<HTMLDivElement>(null);
  const { playing, loading, failed, time, duration } = useEpisode(track.id);
  useReportControls(ref, track.id);

  return (
    <div className="episode-audio" ref={ref} role="group" aria-label={`Audio player: ${track.title}`}>
      <PlayButton className="player-round" playing={playing} loading={loading} onToggle={() => toggleEpisode(track)} label={`${playing ? "Pause" : "Play"} ${track.title}`} />
      <span className="player-time">{clock(time)}</span>
      <input
        className="player-seek"
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(time, duration || 0)}
        onChange={(e) => seekEpisode(Number(e.currentTarget.value))}
        disabled={!duration}
        aria-label="Seek"
        style={{ ["--progress" as string]: `${duration ? Math.min(100, (time / duration) * 100) : 0}%` }}
      />
      <span className="player-time">{duration ? clock(duration) : "--:--"}</span>
      {failed ? <p className="episode-audio-error" role="alert">The audio didn&apos;t load. Press play to try again.</p> : null}
    </div>
  );
}
