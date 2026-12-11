"use client";

import Image from "next/image";
import Link from "next/link";
import { useLayoutEffect, useRef, useState } from "react";

export type HomeSquareEpisode = {
  id: string;
  title: string;
  show_title: string;
  published_at: string | null;
  image_url: string;
};

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "America/New_York",
  });
}

export default function HomeSquareCarousel({ episodes }: { episodes: HomeSquareEpisode[] }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const startingIndex = episodes.length >= 3 ? 1 : 0;
  const [focusedIndex, setFocusedIndex] = useState(startingIndex);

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
  }

  function queueFocusedIndexUpdate() {
    if (frameRef.current !== null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      updateFocusedIndex();
    });
  }

  useLayoutEffect(() => {
    const track = trackRef.current;
    const start = track?.children[startingIndex];
    if (track && start) {
      const trackRect = track.getBoundingClientRect();
      const cardRect = start.getBoundingClientRect();
      track.scrollLeft += cardRect.left + cardRect.width / 2 - trackRect.left - trackRect.width / 2;
    }
    updateFocusedIndex();
    window.addEventListener("resize", queueFocusedIndexUpdate);
    return () => {
      window.removeEventListener("resize", queueFocusedIndexUpdate);
      if (frameRef.current !== null) window.cancelAnimationFrame(frameRef.current);
    };
    // The carousel is server-rendered with a stable episode list for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episodes.length, startingIndex]);

  return (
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
          className={`home-square-card${index === focusedIndex ? " is-focused" : ""}`}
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
  );
}
