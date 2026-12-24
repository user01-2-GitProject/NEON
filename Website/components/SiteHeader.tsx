"use client";

// Sticky header on every page (Jimmy's sketch, 11-30): NEON on the left (the
// brand N mark as shipped + "EON"), a Sign up button on the right for visitors (profile is in the bottom bar),
// the genre carousel underneath. Hidden on the sign-in page.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import GenreCarousel from "@/components/GenreCarousel";

const BARE = ["/login", "/signup", "/mobile-connect"];

type Me = { avatar_url: string | null; initial: string };

export default function SiteHeader() {
  const path = usePathname() ?? "/";
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (BARE.some((p) => path.startsWith(p))) return;
    let live = true;
    fetch("/api/viewer", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!live) return;
        const u = j?.user;
        if (u) {
          const name: string = u.display_name || u.username || u.email || "N";
          setMe({ avatar_url: u.avatar_url ?? null, initial: name.trim().charAt(0).toUpperCase() || "N" });
        }
        setLoaded(true);
      })
      .catch(() => { setLoaded(true); });
    return () => {
      live = false;
    };
  }, [path]);
  if (BARE.some((p) => path.startsWith(p))) return null;

  const signedIn = loaded && me !== null;

  return (
    <header className="site-header">
      <div className="site-header-row">
        <Link href="/" className="site-brand" aria-label="NEON, home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/neon-logo-orbit-still.png" alt="" className="site-brand-mark" />
          <span className="site-brand-words" aria-hidden="true">
            <span className="bw-line"><span className="bw-a">NEEDLESSLY</span> <span className="bw-b">ENGINEERED</span></span>
            <span className="bw-line"><span className="bw-b">ONLINE</span> <span className="bw-a">NETWORK</span></span>
          </span>
        </Link>
        {loaded && !signedIn ? (
          // Visitors get a plain, visible way in (Jimmy, 2026-12-21).
          // Signed-in people reach their profile from the bottom bar.
          <Link href="/signup" className="site-signup">Sign up</Link>
        ) : null}
      </div>
      <GenreCarousel />
    </header>
  );
}
