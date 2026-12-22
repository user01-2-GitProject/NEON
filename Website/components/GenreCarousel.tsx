"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GENRES } from "@/lib/genres";

const [news, ...otherGenres] = GENRES;
const links = [
  { label: "All", href: "/browse", style: " genre-chip-all" },
  { label: news.label, href: `/${news.slug}`, style: "" },
  { label: "LIVE", href: "/live", style: " genre-chip-live" },
  { label: "Forum", href: "/forum", style: "" },
  ...otherGenres.map(({ label, slug }) => ({ label, href: `/${slug}`, style: "" })),
];

export default function GenreCarousel() {
  const pathname = usePathname();
  const track = useRef<HTMLDivElement>(null);
  // When the chips overflow, they're drawn three times and the scroll is kept
  // on the middle copy, so swiping never hits an end. The extra copies are
  // hidden from screen readers and the keyboard.
  const [loop, setLoop] = useState(false);
  // Dim LIVE chip when nobody is listening; glows while the show is on the air.
  const [live, setLive] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = () =>
      fetch("/api/live/status", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (alive && j) setLive(Boolean(j.live));
        })
        .catch(() => {});
    check();
    const timer = setInterval(check, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return;
    const measure = () => {
      if (loop) return;
      if (el.scrollWidth > el.clientWidth + 1) setLoop(true);
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [loop]);

  useLayoutEffect(() => {
    const el = track.current;
    if (!el || !loop) return;
    const set = el.scrollWidth / 3;
    el.scrollLeft = set;
    const onScroll = () => {
      const w = el.scrollWidth / 3;
      if (el.scrollLeft < w * 0.5) el.scrollLeft += w;
      else if (el.scrollLeft > w * 1.5) el.scrollLeft -= w;
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [loop]);

  const copies = loop ? [0, 1, 2] : [1];
  return (
    <nav className="genre-carousel" aria-label="Podcast genres">
      <div className="genre-track" ref={track}>
        {copies.flatMap((copy) =>
          links.map(({ label, href, style }) => {
            const isLive = href === "/live";
            const active = isLive ? (pathname === "/live" || pathname?.startsWith("/live/") === true) : pathname === href;
            const extra = copy !== 1;
            return (
              <Link
                key={`${copy}-${href}`}
                href={href}
                aria-current={active && !extra ? "page" : undefined}
                aria-hidden={extra || undefined}
                tabIndex={extra ? -1 : undefined}
                className={`genre-chip${active ? " genre-chip-active" : ""}${style}${isLive ? (live ? " genre-chip-on-air" : " genre-chip-off-air") : ""}`}
              >
                {label}
              </Link>
            );
          }),
        )}
      </div>
    </nav>
  );
}
