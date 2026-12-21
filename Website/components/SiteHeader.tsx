"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import GenreCarousel from "@/components/GenreCarousel";

const BARE = ["/login", "/mobile-connect"];

export default function SiteHeader() {
  const path = usePathname() ?? "/";
  if (BARE.some((p) => path.startsWith(p))) return null;

  return (
    <header className="site-header">
      <div className="site-header-row">
        <Link href="/" className="site-brand" aria-label="NEON, home">
          <span className="site-brand-words" aria-hidden="true">
            <span className="bw-line"><span className="bw-a">NEEDLESSLY</span> <span className="bw-b">ENGINEERED</span></span>
            <span className="bw-line"><span className="bw-b">ONLINE</span> <span className="bw-a">NETWORK</span></span>
          </span>
        </Link>
      </div>
      <GenreCarousel />
    </header>
  );
}
