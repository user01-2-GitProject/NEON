"use client";

// One episode as a 1:1 square cover on a genre page. The round button on the
// cover morphs between play and pause and drives the persistent player, so
// playback carries on when the page changes.

import Link from "next/link";
import PlayButton from "@/components/PlayButton";
import OfficialBadge from "@/components/OfficialBadge";
import { CorrectionFlag } from "@/components/CorrectionFlag";
import type { EpisodeCorrection } from "@/lib/corrections";
import { toggleEpisode, useEpisode, type Track } from "@/lib/player-store";

export default function EpisodeSquare({ track, showId, showTitle, isOfficial, corrections }: {
  track: Track;
  showId: string;
  showTitle: string;
  isOfficial: boolean;
  corrections: EpisodeCorrection[] | null;
}) {
  const { playing, loading, failed } = useEpisode(track.id);
  return (
    <div className="episode-square">
      <div className="episode-square-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={track.art} alt="" width={480} height={480} loading="lazy" />
        <PlayButton
          className="episode-square-play"
          playing={playing}
          loading={loading}
          onToggle={() => toggleEpisode(track)}
          label={`${playing ? "Pause" : "Play"} ${track.title}`}
        />
      </div>
      <p className="genre-show-name"><Link className="show-title-text" href={`/shows/${showId}`}>{isOfficial ? <OfficialBadge size={16} /> : null}{showTitle}</Link></p>
      <h3><Link className="episode-title-text" href={`/episodes/${track.id}`}>{track.title}</Link></h3>
      <CorrectionFlag compact corrections={corrections} href={`/episodes/${track.id}`} />
      {failed ? <p className="episode-audio-error" role="alert">The audio didn&apos;t load. Press play to try again.</p> : null}
    </div>
  );
}
