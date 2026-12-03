"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GENRES } from "@/lib/genres";

const [news, ...otherGenres] = GENRES;
const links = [
  { label: "All", href: "/", style: " genre-chip-all" },
  { label: news.label, href: `/${news.slug}`, style: "" },
  { label: "LIVE", href: "/live", style: " genre-chip-live" },
  ...otherGenres.map(({ label, slug }) => ({ label, href: `/${slug}`, style: "" })),
];

export default function GenreCarousel() {
  const pathname = usePathname();
  return (
    <nav className="genre-carousel" aria-label="Podcast genres">
      <div className="genre-track">
        {links.map(({ label, href, style }) => {
          const active = pathname === href || (href === "/live" && pathname?.startsWith("/live/"));
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`genre-chip${active ? " genre-chip-active" : ""}${style}`}
            >
              {label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
