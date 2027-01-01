"use client";

// One episode as a 1:1 square cover on a genre page. The round button on the
// cover morphs between play and pause and drives the persistent player, so
// playback carries on when the page changes.

import Link from "next/link";
import PlayIcon from "@/components/PlayIcon";
import { toggleEpisode, useEpisode, type Track } from "@/lib/player-store";

export default function EpisodeSquare({ track, showId, showTitle }: { track: Track; showId: string; showTitle: string }) {
  const { playing, loading, failed } = useEpisode(track.id);
  return (
    <div className="episode-square">
      <div className="episode-square-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={track.art} alt="" width={480} height={480} loading="lazy" />
        <button
          type="button"
          className="episode-square-play"
          data-playing={playing}
          onClick={() => toggleEpisode(track)}
          aria-label={`${playing ? "Pause" : "Play"} ${track.title}`}
          aria-busy={loading}
        >
          <PlayIcon playing={playing} size={26} />
        </button>
      </div>
      <p className="genre-show-name"><Link className="show-title-text" href={`/shows/${showId}`}>{showTitle}</Link></p>
      <h3><Link className="episode-title-text" href={`/episodes/${track.id}`}>{track.title}</Link></h3>
      {failed ? <p className="episode-audio-error" role="alert">The audio didn&apos;t load. Press play to try again.</p> : null}
    </div>
  );
}
