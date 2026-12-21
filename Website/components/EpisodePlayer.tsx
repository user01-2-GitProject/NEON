"use client";

// The episode page's player (jimmy, 2026-12-15): replaces the browser's plain
// white audio bar with a NEON one. Cover, show and title on the left; a gold
// play button, a scrubber, skip and speed controls; the play count NEON keeps
// across every app; and "Listen on" buttons for the show's Apple Podcasts and
// Spotify pages. The audio loads only when someone presses play, so a page
// view never counts as a play (lib/plays.ts).

import Image from "next/image";
import OfficialBadge from "@/components/OfficialBadge";
import Link from "next/link";
import { useRef, useState, type KeyboardEvent } from "react";
import { BRAND_ICONS } from "@/lib/brand-icons";

type Props = {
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
};

const SPEEDS = [1, 1.25, 1.5, 2];

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Tag the NEON player's own fetches so the play counter credits the website. */
function taggedSrc(src: string): string {
  try {
    const url = new URL(src, "http://neon.local");
    url.searchParams.set("src", "web");
    return src.startsWith("/") ? `${url.pathname}${url.search}` : url.href;
  } catch {
    return src;
  }
}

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
  const audioRef = useRef<HTMLAudioElement>(null);
  const [brokenArt, setBrokenArt] = useState<string | null>(null);
  const episodeArt = props.artUrl && props.artUrl !== brokenArt && props.artUrl !== props.showArt ? props.artUrl : null;
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [failed, setFailed] = useState(false);

  function toggle() {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      setLoading(true);
      setFailed(false);
      void audio.play().catch(() => {
        setLoading(false);
        setPlaying(false);
        setFailed(true);
      });
    } else {
      audio.pause();
    }
  }

  function seek(to: number) {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    audio.currentTime = Math.max(0, Math.min(to, duration));
    setTime(audio.currentTime);
  }

  function cycleSpeed() {
    const next = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  function onKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.target !== event.currentTarget) return;
    if (event.code === "Space") { event.preventDefault(); toggle(); }
    else if (event.key === "ArrowLeft") { event.preventDefault(); seek(time - 15); }
    else if (event.key === "ArrowRight") { event.preventDefault(); seek(time + 15); }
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

        <audio
          ref={audioRef}
          src={taggedSrc(props.src)}
          preload="none"
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onDurationChange={(e) => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
          onPlaying={() => { setPlaying(true); setLoading(false); }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onWaiting={() => setLoading(true)}
          onError={() => { setLoading(false); setPlaying(false); setFailed(true); }}
        />

        <div className="episode-player-controls">
          <button type="button" className="episode-player-skip" onClick={() => seek(time - 15)} disabled={!duration} aria-label="Back 15 seconds">−15</button>
          <button type="button" className={`episode-player-play${playing ? " is-playing" : ""}`} onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
            {loading && !playing ? (
              <span className="episode-player-spinner" aria-hidden="true" />
            ) : playing ? (
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M6 5h4v14H6zM14 5h4v14h-4z" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path fill="currentColor" d="M8 5v14l11-7z" /></svg>
            )}
          </button>
          <button type="button" className="episode-player-skip" onClick={() => seek(time + 15)} disabled={!duration} aria-label="Forward 15 seconds">+15</button>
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
            onChange={(e) => seek(Number(e.currentTarget.value))}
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
