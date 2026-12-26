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
    const middle = el.children[1];
    const distance = () => middle.getBoundingClientRect().left - el.children[0].getBoundingClientRect().left;
    const center = () => { el.scrollLeft = distance(); };
    const wrap = () => {
      const width = distance();
      const midpoint = el.scrollLeft + el.clientWidth / 2;
      if (midpoint < width) el.scrollLeft += width;
      else if (midpoint >= 2 * width) el.scrollLeft -= width;
    };
    center();
    const observer = new ResizeObserver(center);
    observer.observe(middle);
    el.addEventListener("scroll", wrap, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", wrap);
    };
  }, []);

  return (
    <nav className="genre-carousel" aria-label="Podcast genres">
      <div className="genre-track" ref={track}>
        {[0, 1, 2].map((copy) => (
          <div key={copy} className="genre-set">
            {links.map(({ label, href, style }, index) => {
              const isLive = href === "/live";
              const active = isLive ? (pathname === "/live" || pathname?.startsWith("/live/") === true) : pathname === href;
              const extra = copy !== 1;
              return (
                <Link
                  key={href}
                  onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    event.preventDefault();
                    const row = event.currentTarget.parentElement!;
                    const step = event.key === "ArrowLeft" ? -1 : 1;
                    const next = row.children[(index + step + links.length) % links.length] as HTMLElement;
                    next.focus();
                  }}
                  href={href}
                  aria-current={active && !extra ? "page" : undefined}
                  aria-hidden={extra || undefined}
                  tabIndex={extra ? -1 : undefined}
                  className={`genre-chip${active ? " genre-chip-active" : ""}${style}${isLive ? (live ? " genre-chip-on-air" : " genre-chip-off-air") : ""}`}
                >
                  {label}
                </Link>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}
