"use client";

// Site footer: the network's social links (the same list and official marks
// the old site used, Archive/old-website-site/src/App.tsx) plus About,
// Terms and Privacy. Hidden on bare pages like sign-in.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { BRAND_ICONS, type BrandIcon } from "@/lib/brand-icons";

const BARE = ["/login", "/mobile-connect"];

const SOCIALS: { name: string; href: string; icon: BrandIcon }[] = [
  { name: "YouTube", href: "https://www.youtube.com/@N.E.O.Network", icon: BRAND_ICONS.youtube },
  { name: "TikTok", href: "https://www.tiktok.com/@needlesslyengineered", icon: BRAND_ICONS.tiktok },
  { name: "X", href: "https://x.com/N_E_O_Network", icon: BRAND_ICONS.x },
  { name: "Facebook", href: "https://www.facebook.com/profile.php?id=61596419051860", icon: BRAND_ICONS.facebook },
  { name: "Instagram", href: "https://www.instagram.com/needlesslyengineered_/", icon: BRAND_ICONS.instagram },
  { name: "Threads", href: "https://www.threads.com/@needlesslyengineered_", icon: BRAND_ICONS.threads },
];

export default function SiteFooter() {
  const pathname = usePathname() ?? "/";
  if (BARE.some((p) => pathname.startsWith(p))) return null;
  return (
    <footer className="site-footer" aria-label="Site footer">
      <div className="site-footer-inner">
        <nav className="site-footer-social" aria-label="NEON on social media">
          {SOCIALS.map((s) => (
            <a
              key={s.name}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`NEON on ${s.name} (opens in a new tab)`}
              title={s.name}
              className="site-footer-social-link"
              style={s.icon.color ? { color: s.icon.color } : undefined}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d={s.icon.path} />
              </svg>
            </a>
          ))}
        </nav>
        <nav className="site-footer-legal" aria-label="Legal and about">
          {pathname === "/" && <>
            <button type="button" className="site-footer-link ascent-replay" onClick={() => window.dispatchEvent(new Event("neon:replay-ascent"))}>Replay intro</button>
            <span className="site-footer-sep" aria-hidden="true">·</span>
          </>}
          <Link href="/forum" className="site-footer-link">Forum</Link>
          <span className="site-footer-sep" aria-hidden="true">·</span>
          <Link href="/about" className="site-footer-link">About</Link>
          <span className="site-footer-sep" aria-hidden="true">·</span>
          <Link href="/terms" className="site-footer-link">Terms</Link>
          <span className="site-footer-sep" aria-hidden="true">·</span>
          <Link href="/privacy" className="site-footer-link">Privacy</Link>
          <span className="site-footer-sep" aria-hidden="true">·</span>
          <Link href="/email-choices" className="site-footer-link">Email choices</Link>
        </nav>
        <p className="site-footer-copy">© {new Date().getFullYear()} Needlessly Engineered Online Network</p>
      </div>
    </footer>
  );
}
