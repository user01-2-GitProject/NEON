"use client";

import Image from "next/image";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { shortDate } from "@/lib/format-date";

export type HomeSquareEpisode = {
  id: string;
  title: string;
  show_title: string;
  published_at: string | null;
  image_url: string;
};

export default function HomeSquareCarousel({ episodes }: { episodes: HomeSquareEpisode[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const startingIndex = episodes.length >= 3 ? Math.floor((episodes.length - 1) / 2) : 0;
  const [focusedIndex, setFocusedIndex] = useState(startingIndex);
  const [slider, setSlider] = useState(0);

  function updateFocusedIndex() {
    const track = trackRef.current;
    if (!track) return;

    const trackRect = track.getBoundingClientRect();
    const viewportCenter = trackRect.left + trackRect.width / 2;
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    Array.from(track.children).forEach((child, index) => {
      const childRect = (child as HTMLElement).getBoundingClientRect();
      const childCenter = childRect.left + childRect.width / 2;
      const distance = Math.abs(childCenter - viewportCenter);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });

    setFocusedIndex((current) => (current === nearestIndex ? current : nearestIndex));
    const span = track.scrollWidth - track.clientWidth;
    setSlider(span > 0 ? Math.round((track.scrollLeft / span) * 1000) : 0);
  }

  function queueFocusedIndexUpdate() {
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      updateFocusedIndex();
    });
  }

  const touchedRef = useRef(false);

  // Open with tile 1 in the middle (one tile on each side). The page layout is
  // still settling on first paint, so keep re-centring until the reader moves it.
  useLayoutEffect(() => {
    const track = trackRef.current;
    function centreStart() {
      const start = track?.children[startingIndex] as HTMLElement | undefined;
      if (!track || !start || touchedRef.current) return;
      const trackBox = track.getBoundingClientRect();
      const startBox = start.getBoundingClientRect();
      // Rects include the focus scale, but scaling is about the tile's centre, so its centre is exact.
      const delta = startBox.left + startBox.width / 2 - (trackBox.left + trackBox.width / 2);
      if (Math.abs(delta) > 1) track.scrollLeft += delta;
      updateFocusedIndex();
    }
    centreStart();
    const raf = window.requestAnimationFrame(centreStart);
    const timer = window.setTimeout(centreStart, 400);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(centreStart);
    observer?.observe(track as Element);
    const touch = () => { touchedRef.current = true; };
    track?.addEventListener("pointerdown", touch, { passive: true });
    track?.addEventListener("wheel", touch, { passive: true });
    window.addEventListener("load", centreStart);
    window.addEventListener("resize", queueFocusedIndexUpdate);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      observer?.disconnect();
      track?.removeEventListener("pointerdown", touch);
      track?.removeEventListener("wheel", touch);
      window.removeEventListener("load", centreStart);
      window.removeEventListener("resize", queueFocusedIndexUpdate);
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    };
    // The carousel is server-rendered with a stable episode list for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodes.length, startingIndex]);

  const drag = (on: boolean) => trackRef.current?.classList.toggle("home-square-carousel-dragging", on);

  return (
    <>
    <div
      ref={trackRef}
      className="home-square-carousel"
      onScroll={queueFocusedIndexUpdate}
      aria-label="Newest episode covers"
    >
      {episodes.map((episode, index) => (
        <Link
          href={`/episodes/${episode.id}`}
          key={episode.id}
          className={`home-square-card${index === focusedIndex ? " is-focused" : index < focusedIndex ? " is-before" : " is-after"}`}
          aria-current={index === focusedIndex ? "true" : undefined}
        >
          <span className="home-square-art-wrap">
            <Image
              className="home-square-art"
              src={episode.image_url}
              alt=""
              width={600}
              height={600}
              unoptimized
            />
          </span>
          <span className="home-square-body">
            <span className="home-square-title episode-title-text">{episode.title}</span>
            <span className="home-square-meta show-title-text">
              {episode.show_title}
              {episode.published_at ? `, ${shortDate(episode.published_at)}` : ""}
            </span>
          </span>
        </Link>
      ))}
    </div>
    {episodes.length >= 3 ? (
      // The gold bar under the covers is the slider: a glowing gold handle
      // (one episode wide) rides the bar, and a native range input on top
      // takes the drag, taps and arrow keys.
      <div className="home-square-slider-wrap">
        <span className="home-square-slider-bar" aria-hidden="true" />
        <span
          className="home-square-slider-handle"
          aria-hidden="true"
          style={{
            width: `${100 / episodes.length}%`,
            left: `${(slider / 1000) * (100 - 100 / episodes.length)}%`,
          }}
        />
        <input
          type="range"
          className="home-square-slider"
          min={0}
          max={1000}
          value={slider}
          aria-label="Slide the newest episodes"
          onChange={(e) => {
            const track = trackRef.current;
            if (track) track.scrollLeft = (Number(e.target.value) / 1000) * (track.scrollWidth - track.clientWidth);
          }}
          onPointerDown={() => drag(true)}
          onPointerUp={() => drag(false)}
          onPointerCancel={() => drag(false)}
          onBlur={() => drag(false)}
        />
      </div>
    ) : null}
    </>
  );
}
