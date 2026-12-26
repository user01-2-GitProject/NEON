"use client";

// Sticky header on every page: the logo and the network's full name fill the
// top row edge to edge, letters as tall as the logo (Jimmy's sketch,
// 2026-12-25). The genre carousel sits underneath, with a Sign up button at its
// right end for visitors (profile is in the bottom bar). Hidden on the sign-in page.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import GenreCarousel from "@/components/GenreCarousel";

const BARE = ["/login", "/signup", "/mobile-connect"];

// One line of the name. `size` is the type size at which the line is naturally
// WORDMARK_WIDTH wide in Playfair Display 800; textLength then holds it to
// exactly that width, also while the web font is still loading.
type Line = { y: number; size: number; words: [text: string, tone: "a" | "b"][] };
const WORDMARK_WIDTH = 1000;

function Wordmark({ className, height, lines }: { className: string; height: number; lines: Line[] }) {
  return (
    <svg className={`site-wordmark ${className}`} viewBox={`0 0 ${WORDMARK_WIDTH} ${height}`} aria-hidden="true" focusable="false">
      {lines.map(({ y, size, words }) => (
        <text key={y} x="0" y={y} fontSize={size} textLength={WORDMARK_WIDTH} lengthAdjust="spacingAndGlyphs">
          {words.map(([text, tone], i) => (
            <tspan key={text} className={`bw-${tone}`}>{i ? ` ${text}` : text}</tspan>
          ))}
        </text>
      ))}
    </svg>
  );
}

// Phones: three lines. The logo column in globals.css uses the same height.
const PHONE_LINES: Line[] = [
  { y: 113, size: 155.6, words: [["NEEDLESSLY", "a"]] },
  { y: 239, size: 150.4, words: [["ENGINEERED", "b"]] },
  { y: 334, size: 106.2, words: [["ONLINE", "a"], ["NETWORK", "b"]] },
];
// Wider screens: two lines.
const WIDE_LINES: Line[] = [
  { y: 55, size: 75.2, words: [["NEEDLESSLY", "a"], ["ENGINEERED", "b"]] },
  { y: 145, size: 106.2, words: [["ONLINE", "b"], ["NETWORK", "a"]] },
];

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
          <img src="/brand/neon-logo-header.webp" alt="" className="site-brand-mark" />
          <Wordmark className="site-wordmark-phone" height={337} lines={PHONE_LINES} />
          <Wordmark className="site-wordmark-wide" height={148} lines={WIDE_LINES} />
        </Link>
      </div>
      <div className="site-header-desks">
        <GenreCarousel />
        {loaded && !signedIn ? (
          // Visitors get a plain, visible way in (Jimmy, 2026-12-21).
          // Signed-in people reach their profile from the bottom bar.
          <Link href="/signup" className="site-signup">Sign up</Link>
        ) : null}
      </div>
    </header>
  );
}
