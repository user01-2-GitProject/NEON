"use client";

// The row of tall clips under "Latest episodes". One plays at a time.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { HomeClip } from "@/lib/clips";
import { pauseEpisode } from "@/lib/player-store";

const clipPath = (id: string) => `/api/clips/${id}`;

export default function ClipRow({ clips, owner }: { clips: HomeClip[]; owner: boolean }) {
  const row = useRef<HTMLUListElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  function onlyThis(playing: HTMLVideoElement) {
    pauseEpisode();
    row.current?.querySelectorAll("video").forEach((video) => { if (video !== playing) video.pause(); });
  }

  async function takeDown(id: string) {
    if (asking !== id) return setAsking(id);
    setError(null);
    try {
      if (!(await fetch(clipPath(id), { method: "DELETE" })).ok) throw new Error("refused");
      router.refresh();
    } catch {
      setError("The clip wasn't taken down. Try again in a minute.");
    }
    setAsking(null);
  }

  return (
    <>
      {error ? <p role="alert">{error}</p> : null}
      <ul className="clip-row" ref={row}>
        {clips.map((clip) => (
          <li key={clip.id}>
            {/* The still stands in until someone presses play. Without one, #t shows a moment of the clip. */}
            <video src={`${clipPath(clip.id)}${clip.has_still ? "" : "#t=0.5"}`} poster={clip.has_still ? `${clipPath(clip.id)}?still` : undefined} preload={clip.has_still ? "none" : "metadata"} controls playsInline aria-label={clip.show_title ? `Clip from ${clip.title}, ${clip.show_title}` : `Clip: ${clip.title}`} onPlay={(e) => onlyThis(e.currentTarget)} />
            {clip.episode_id ? (
              <Link href={`/episodes/${clip.episode_id}`}>
                <small className="show-title-text">{clip.show_title}</small>
                <strong className="episode-title-text">{clip.title}</strong>
              </Link>
            ) : <strong>{clip.title}</strong>}
            {owner ? <button type="button" className="secondary" onClick={() => void takeDown(clip.id)}>{asking === clip.id ? "Yes, take it down" : "Take down"}</button> : null}
          </li>
        ))}
      </ul>
    </>
  );
}
