"use client";

// The masthead scrolls normally. Only its sibling genre bar sticks: the logo and the network's full name fill the
// top row edge to edge, on one line, letters nearly as tall as the logo
// (Jimmy's sketch, 2026-12-25). The genre carousel sits underneath, with a Sign up button at its
// right end for visitors (profile is in the bottom bar). Hidden on the sign-in page.
import { ME_CHANGED } from "@/lib/me-changed";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import GenreCarousel from "@/components/GenreCarousel";
import HomeAscent from "@/components/HomeAscent";

const BARE = ["/login", "/signup", "/mobile-connect"];

// The network's name on ONE line at every screen size, never stacked (Jimmy,
// 2026-12-26). It is drawn 1000 units wide and pinned to exactly that width, so
// it always runs edge to edge. preserveAspectRatio="none" lets globals.css make
// the letters taller than they are wide, like a newspaper nameplate.
const NAME: [word: string, tone: "a" | "b"][] = [
  ["NEEDLESSLY", "a"], ["ENGINEERED", "b"], ["ONLINE", "a"], ["NETWORK", "b"],
];

function Wordmark() {
  return (
    <svg className="site-wordmark" viewBox="0 0 1000 33" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <text x="0" y="32.2" fontSize="44.7" textLength="1000" lengthAdjust="spacingAndGlyphs">
        {NAME.map(([word, tone], i) => (
          <tspan key={word} className={`bw-${tone}`}>{i ? ` ${word}` : word}</tspan>
        ))}
      </text>
    </svg>
  );
}

type Me = { avatar_url: string | null; initial: string };

export default function SiteHeader() {
  const path = usePathname() ?? "/";
  const [enteredAtHome] = useState(path === "/");
  // The logo always leads back to the opening scroll, from any page.
  const [asked, setAsked] = useState(false);
  const toOpening = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (path === "/") event.preventDefault();
    setAsked(true);
  };
  const masthead = useRef<HTMLElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const node = masthead.current;
    if (!node || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      setPinned(!entry.isIntersecting && entry.boundingClientRect.bottom <= 0);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [path]);
  const [me, setMe] = useState<Me | null>(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (BARE.some((p) => path.startsWith(p))) return;
    let live = true;
    const load = () => void fetch("/api/viewer", { cache: "no-store" })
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
    load();
    window.addEventListener(ME_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(ME_CHANGED, load);
    };
  }, [path]);
  if (BARE.some((p) => path.startsWith(p))) return null;

  const signedIn = loaded && me !== null;

  return (
    <>
      {path === "/" && <HomeAscent enteredAtHome={enteredAtHome} asked={asked} onAsked={() => setAsked(false)} />}
      <header className="site-header" ref={masthead}>
        <div className="site-header-row">
          <Link href="/" className="site-brand" aria-label="NEON, home" scroll={false} onClick={toOpening}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/neon-logo-header.webp" alt="" className="site-brand-mark" />
            <Wordmark />
          </Link>
        </div>
      </header>
      <div className="site-header site-header-desks" data-pinned={pinned}>
        {pinned && (
          <Link className="desks-home" href="/" aria-label="NEON home" scroll={false} onClick={toOpening}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/neon-logo-header.webp" width="32" height="32" alt="" />
          </Link>
        )}
        <GenreCarousel />
        {pinned ? (
          <Link href="/shows/new" className="site-signup">+ Create</Link>
        ) : loaded && !signedIn ? (
          // Visitors get a plain, visible way in (Jimmy, 2026-12-21).
          // Signed-in people reach their profile from the bottom bar.
          <Link href="/signup" className="site-signup">Sign up</Link>
        ) : null}
      </div>
    </>
  );
}
