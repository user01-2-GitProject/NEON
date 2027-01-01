"use client";

// The episode page's player (jimmy, 2026-12-15): replaces the browser's plain
// white audio bar with a NEON one. Cover, show and title on the left; a gold
// play button, a scrubber, skip and speed controls; the play count NEON keeps
// across every app; and "Listen on" buttons for the show's Apple Podcasts and
// Spotify pages. The audio itself is the site-wide player (lib/player-store.ts),
// so it keeps going when the listener opens another page.

import Image from "next/image";
import OfficialBadge from "@/components/OfficialBadge";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import PlayButton from "@/components/PlayButton";
import { useReportControls } from "@/components/useReportControls";
import { BRAND_ICONS } from "@/lib/brand-icons";
import { clock, cycleSpeed, seekEpisode, toggleEpisode, useEpisode, usePlayer } from "@/lib/player-store";

type Props = {
  id: string;
  src: string;
  title: string;
  showTitle: string;
  official?: boolean;
  showHref: string;
  artUrl: string | null;
  showArt: string;
  episodeHref?: string;
  dateLabel: string | null;
  dateIso: string | null;
  secondaryLabel: string | null;
  appleUrl: string | null;
  spotifyUrl: string | null;
  /** Seconds in, from a link shared at a moment (?t=83). */
  startAt?: number;
};

function BrandButton({ href, kind }: { href: string; kind: "applePodcasts" | "spotify" }) {
  const icon = BRAND_ICONS[kind];
  return (
    <a className="episode-player-listen" href={href} target="_blank" rel="noreferrer">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill={icon.color ?? "currentColor"} d={icon.path} /></svg>
      <span>Listen on {icon.title}</span>
    </a>
  );
}

export default function EpisodePlayer(props: Props) {
  const controlsRef = useRef<HTMLDivElement>(null);
  const [brokenArt, setBrokenArt] = useState<string | null>(null);
  const episodeArt = props.artUrl && props.artUrl !== brokenArt && props.artUrl !== props.showArt ? props.artUrl : null;
  const { track, playing, loading, failed, time: at, duration } = useEpisode(props.id);
  const startAt = props.startAt ?? 0;
  // Before the first play, show where a shared link will start.
  const time = track ? at : startAt;
  const { speed } = usePlayer();
  useReportControls(controlsRef, props.id);

  const toggle = () => toggleEpisode({ id: props.id, src: props.src, title: props.title, showTitle: props.showTitle, art: episodeArt ?? props.showArt }, startAt);

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.code === "Space") { event.preventDefault(); toggle(); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); seekEpisode(time - 15); }
    else if (event.key === "ArrowRight") { event.preventDefault(); seekEpisode(time + 15); }
  }

  const progress = duration ? Math.min(100, (time / duration) * 100) : 0;

  return (
    <section className="episode-player" aria-label={`Player: ${props.title}`}>
      <Image className="episode-player-art" src={episodeArt ?? props.showArt} alt="" width={480} height={480} unoptimized priority={!props.episodeHref}
        onError={() => { if (episodeArt) setBrokenArt(episodeArt); }} />
      <div className="episode-player-main" tabIndex={0} role="group" aria-label="Playback" onKeyDown={onKey}>
        <Link href={props.showHref} className="episode-player-show show-title-text">
          {episodeArt && <Image className="episode-player-show-art" src={props.showArt} width={56} height={56} alt="" unoptimized />}
          {props.official ? <OfficialBadge size={22} /> : null}
          {props.showTitle}
        </Link>
        {props.episodeHref ? (
          <h2 className="episode-player-title"><Link href={props.episodeHref}>{props.title}</Link></h2>
        ) : (
          <h1 className="episode-player-title episode-title-text">{props.title}</h1>
        )}
        <p className="episode-player-meta">
          {props.dateLabel && props.dateIso ? <time dateTime={props.dateIso}>{props.dateLabel}</time> : null}
          {props.dateLabel && props.secondaryLabel ? <span aria-hidden="true"> · </span> : null}
          {props.secondaryLabel ? <span>{props.secondaryLabel}</span> : null}
        </p>

        <div className="episode-player-controls" ref={controlsRef}>
          <button type="button" className="episode-player-skip" onClick={() => seekEpisode(time - 15)} disabled={!duration} aria-label="Back 15 seconds">−15</button>
          {loading && !playing ? (
            <span className="episode-player-play" aria-busy="true"><span className="episode-player-spinner" aria-hidden="true" /></span>
          ) : (
            <PlayButton className={`episode-player-play${playing ? " is-playing" : ""}`} playing={playing} loading={loading} onToggle={toggle} label={playing ? "Pause" : "Play"} />
          )}
          <button type="button" className="episode-player-skip" onClick={() => seekEpisode(time + 15)} disabled={!duration} aria-label="Forward 15 seconds">+15</button>
          <button type="button" className="episode-player-speed" onClick={cycleSpeed} aria-label={`Playback speed ${speed} times. Change speed`}>{speed}×</button>
        </div>

        <div className="episode-player-scrub">
          <span className="episode-player-time">{clock(time)}</span>
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(time, duration || 0)}
            onChange={(e) => seekEpisode(Number(e.currentTarget.value))}
            disabled={!duration}
            aria-label="Seek"
            style={{ ["--progress" as string]: `${progress}%` }}
          />
          <span className="episode-player-time">{duration ? clock(duration) : "--:--"}</span>
        </div>
        {failed ? <p className="episode-player-error" role="alert">This episode&apos;s audio didn&apos;t load. Check your connection and press play again.</p> : null}

        {props.appleUrl || props.spotifyUrl ? (
          <div className="episode-player-listens">
            {props.appleUrl ? <BrandButton href={props.appleUrl} kind="applePodcasts" /> : null}
            {props.spotifyUrl ? <BrandButton href={props.spotifyUrl} kind="spotify" /> : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
