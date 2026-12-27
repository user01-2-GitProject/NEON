"use client";

import Image from "next/image";
import OfficialBadge from "@/components/OfficialBadge";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";
import { shortDate } from "@/lib/format-date";

/** One cover in the lead carousel: a show's newest episode, or the show itself. */
export type HomeSquareTile = {
  key: string;
  href: string;
  title: string;
  show_title: string;
  published_at: string | null;
  image_url: string;
};

export default function HomeSquareCarousel({ episodes }: { episodes: HomeSquareTile[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  // Open with the third cover in the middle (two on each side on a desktop),
  // or the true middle when there are fewer than five.
  const startingIndex = Math.max(0, Math.min(2, Math.floor((episodes.length - 1) / 2)));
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

  // Desktop arrows: bring the previous or next cover to the middle.
  function step(by: number) {
    const track = trackRef.current;
    const target = track?.children[Math.max(0, Math.min(episodes.length - 1, focusedIndex + by))] as HTMLElement | undefined;
    if (!track || !target) return;
    touchedRef.current = true;
    const trackBox = track.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    track.scrollBy({ left: box.left + box.width / 2 - (trackBox.left + trackBox.width / 2), behavior: "smooth" });
  }

  const drag = (on: boolean) => trackRef.current?.classList.toggle("home-square-carousel-dragging", on);

  return (
    <>
    <div className="home-square-stage">
    {episodes.length > 1 ? (
      <>
        <button type="button" className="home-square-arrow home-square-arrow-prev" onClick={() => step(-1)} disabled={focusedIndex === 0} aria-label="Previous show">
          <span aria-hidden="true">‹</span>
        </button>
        <button type="button" className="home-square-arrow home-square-arrow-next" onClick={() => step(1)} disabled={focusedIndex >= episodes.length - 1} aria-label="Next show">
          <span aria-hidden="true">›</span>
        </button>
      </>
    ) : null}
    <div
      ref={trackRef}
      className="home-square-carousel"
      onScroll={queueFocusedIndexUpdate}
      aria-label="Every show's newest episode"
    >
      {episodes.map((episode, index) => (
        <Link
          href={episode.href}
          key={episode.key}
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
            {episode.published_at || episode.title !== episode.show_title ? (
              <span className="home-square-meta show-title-text">
                <OfficialBadge size={22} />
                {episode.show_title}
                {episode.published_at ? `, ${shortDate(episode.published_at)}` : ""}
              </span>
            ) : null}
          </span>
        </Link>
      ))}
    </div>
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
          aria-label="Slide through the shows"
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
