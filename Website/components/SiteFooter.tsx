"use client";

// Site footer: brand-styled social links (open in new tab) plus Legal/About.
// Cards 037 (social icons) and 038 (Legal + About).
import Link from "next/link";
import { usePathname } from "next/navigation";

const BARE = ["/login", "/mobile-connect"];

const SOCIALS = [
  {
    label: "YouTube",
    href: "https://www.youtube.com/channel/UCgFSwTL3MBNvrL9wD2ah5Lw",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.5 12 3.5 12 3.5s-7.5 0-9.4.6A3 3 0 0 0 .5 6.2 31.6 31.6 0 0 0 0 12a31.6 31.6 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.6 9.4.6 9.4.6s7.5 0 9.4-.6a3 3 0 0 0 2.1-2.1A31.6 31.6 0 0 0 24 12a31.6 31.6 0 0 0-.5-5.8zM9.6 15.5V8.5l6.3 3.5-6.3 3.5z" />
      </svg>
    ),
  },
  {
    label: "Instagram",
    href: "https://www.instagram.com/needlesslyengineered_/",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
      </svg>
    ),
  },
  {
    label: "Threads",
    href: "https://www.threads.net/@needlesslyengineered_",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M12.186 24h-.007c-3.58 0-.96-1.42-5.88-2.09C3.34 21.2 1.04 18.5 1.04 14.99V14.9c0-3.52 2.3-6.22 5.26-6.93 1.44-.35 3.08-.34 4.58.04V9.5c0-1.1-.4-1.72-1.3-1.72-.7 0-1.14.4-1.14 1.1v.4H5.9v-.4c0-2.1 1.5-3.5 3.7-3.5 2.2 0 3.7 1.4 3.7 3.5v1.6c1.5.5 2.8 1.4 3.7 2.7l-1.9 1.4c-.7-1-1.7-1.7-2.9-2.1v6.6c1.2-.4 2.2-1.2 2.9-2.2l1.9 1.4c-.9 1.3-2.2 2.2-3.8 2.7.1 2.1-1.4 3.6-3.6 3.6zm-1.5-9.6v-2.2c-1.4-.4-2.7-.3-3.8.1-1.5.6-2.4 2.1-2.4 4.1v.1c0 2 1.1 3.5 2.8 4 1.3.4 2.5.3 3.4-.1v-5.9z" />
      </svg>
    ),
  },
  {
    label: "Facebook",
    href: "https://www.facebook.com/needlesslyengineeredonlinenetwork",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M24 12.07C24 5.4 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.04V9.41c0-3.01 1.79-4.67 4.53-4.67 1.31 0 2.68.23 2.68.23v2.95h-1.51c-1.49 0-1.95.93-1.95 1.88v2.26h3.32l-.53 3.49h-2.79V24C19.61 23.1 24 18.1 24 12.07z" />
      </svg>
    ),
  },
  {
    label: "X",
    href: "https://x.com/N_E_O_Network",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    ),
  },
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
              key={s.label}
              href={s.href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`NEON on ${s.label} (opens in a new tab)`}
              className="site-footer-social-link"
            >
              {s.icon}
            </a>
          ))}
        </nav>
        <nav className="site-footer-legal" aria-label="Legal and about">
          <Link href="/about" className="site-footer-link">
            About
          </Link>
          <span className="site-footer-sep" aria-hidden="true">
            ·
          </span>
          <Link href="/terms" className="site-footer-link">
            Terms
          </Link>
          <span className="site-footer-sep" aria-hidden="true">
            ·
          </span>
          <Link href="/privacy" className="site-footer-link">
            Privacy
          </Link>
        </nav>
        <p className="site-footer-copy">© Needlessly Engineered Online Network LLC</p>
      </div>
    </footer>
  );
}