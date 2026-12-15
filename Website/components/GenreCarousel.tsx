"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GENRES } from "@/lib/genres";

const [news, ...otherGenres] = GENRES;
const links = [
  { label: "All", href: "/browse", style: " genre-chip-all" },
  { label: news.label, href: `/${news.slug}`, style: "" },
  { label: "LIVE", href: "/live", style: " genre-chip-live" },
  ...otherGenres.map(({ label, slug }) => ({ label, href: `/${slug}`, style: "" })),
];

export default function GenreCarousel() {
  const pathname = usePathname();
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
  return (
    <nav className="genre-carousel" aria-label="Podcast genres">
      <div className="genre-track">
        {links.map(({ label, href, style }) => {
          const isLive = href === "/live";
          const active = isLive ? (pathname === "/live" || pathname?.startsWith("/live/") === true) : pathname === href;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`genre-chip${active ? " genre-chip-active" : ""}${style}${isLive ? (live ? " genre-chip-on-air" : " genre-chip-off-air") : ""}`}
            >
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
