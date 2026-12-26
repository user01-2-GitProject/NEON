"use client";

import { useState } from "react";
import { pauseEpisode } from "@/lib/player-store";

export default function HomeVideo({ src }: { src: string }) {
  const [playing, setPlaying] = useState(false);

  return (
    <div className="home-video-frame">
      {playing ? (
        <iframe
          src={src}
          title="NEON on YouTube"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button type="button" aria-label="Play NEON TV" onClick={() => { pauseEpisode(); setPlaying(true); }}>
          <span aria-hidden="true">▶</span>
          NEON TV
        </button>
      )}
    </div>
  );
}
