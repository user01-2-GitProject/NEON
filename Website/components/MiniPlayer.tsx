"use client";

// The bar above the bottom buttons while an episode is loaded. It keeps the
// controls in reach as the listener scrolls or opens other pages, and steps
// aside while the page's own controls for that episode are on screen.

import Link from "next/link";
import PlayIcon from "@/components/PlayIcon";
import { closeEpisode, seekEpisode, toggleEpisode, usePlayer } from "@/lib/player-store";

export default function MiniPlayer() {
  const { track, playing, loading, failed, time, duration, onPage } = usePlayer();
  if (!track || onPage) return null;
  const href = `/episodes/${track.id}`;

  return (
    <section className="mini-player" aria-label="Now playing">
      <span className="mini-player-progress" aria-hidden="true" style={{ width: `${duration ? Math.min(100, (time / duration) * 100) : 0}%` }} />
      <Link href={href} className="mini-player-open">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="mini-player-art" src={track.art} alt="" width={44} height={44} />
        <span className="mini-player-info">
          <span className="mini-player-title">{track.title}</span>
          <span className="mini-player-subtitle">{failed ? "The audio didn't load. Press play to try again." : track.showTitle}</span>
        </span>
      </Link>
      <button type="button" className="mini-player-btn mini-player-skip" onClick={() => seekEpisode(time - 15)} disabled={!duration} aria-label="Back 15 seconds">−15</button>
      <button type="button" className="player-round" onClick={() => toggleEpisode(track)} aria-label={playing ? "Pause" : "Play"} aria-busy={loading}>
        <PlayIcon playing={playing} size={20} />
      </button>
      <button type="button" className="mini-player-btn mini-player-skip" onClick={() => seekEpisode(time + 15)} disabled={!duration} aria-label="Forward 15 seconds">+15</button>
      <button type="button" className="mini-player-btn" onClick={closeEpisode} aria-label="Stop and close the player">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2.4" d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </section>
  );
}
