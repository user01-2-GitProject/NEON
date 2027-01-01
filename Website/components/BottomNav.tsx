"use client";

import { ME_CHANGED } from "@/lib/me-changed";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const homeTab = {
  label: "Home",
  href: "/",
  icon: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12L12 3l9 9" />
      <path d="M5 10v9a1 1 0 001 1h3v-5h6v5h3a1 1 0 001-1v-9" />
    </svg>
  ),
};

type Me = { avatar_url: string | null; initial: string };

const personIcon = (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="8" r="4" />
    <path d="M20 21a8 8 0 00-16 0" />
  </svg>
);

// Ask N.E.O.N. (search + help making a show) has its own page. This button is
// the only way in; it does not go on the All page.
const askTab = {
  label: "Ask N.E.O.N.",
  href: "/ask",
  icon: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" />
      <path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.5-1.5 1-1.5 2" />
      <path d="M12 16.5h.01" />
    </svg>
  ),
};

const libraryTab = {
  label: "Library",
  href: "/subscriptions",
  icon: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z" />
    </svg>
  ),
};

const createTab = {
  label: "CREATE",
  href: "/shows/new",
  create: true,
  icon: (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 3v18M3 12h18" />
    </svg>
  ),
};


export default function BottomNav() {
  const pathname = usePathname();

  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    if (pathname?.startsWith("/login") || pathname?.startsWith("/mobile-connect")) return;
    let live = true;
    const load = () => void fetch("/api/viewer", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!live) return;
        const u = j?.user;
        if (!u) setMe(null);
        else {
          const name: string = u.display_name || u.username || u.email || "N";
          setMe({ avatar_url: u.avatar_url ?? null, initial: name.trim().charAt(0).toUpperCase() || "N" });
        }
      })
      .catch(() => { if (live) setMe(null); });
    load();
    window.addEventListener(ME_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(ME_CHANGED, load);
    };
  }, [pathname]);
  if (pathname?.startsWith("/login") || pathname?.startsWith("/mobile-connect")) return null;

  const signedIn = me !== null;
  const profileHref = signedIn ? "/profile" : "/login";
  const profileLabel = signedIn ? "Profile" : "Sign in";

  const profileTab = {
    label: profileLabel,
    href: profileHref,
    icon: me?.avatar_url ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={me.avatar_url} alt="" className="site-circle-photo" />
    ) : signedIn ? (
      <span className="site-circle site-circle-profile">{me.initial}</span>
    ) : personIcon,
  };
  const tabs = [profileTab, askTab, createTab, libraryTab, homeTab];

  return (
    <nav className="bottom-nav" aria-label="Main navigation">
      {tabs.map((tab) => {
        const active =
          tab.href === "/"
            ? pathname === "/"
            : pathname?.startsWith(tab.href);
        return (
          <Link
            key={tab.label}
            href={tab.href}
            className={`bottom-nav-tab${active ? " bottom-nav-active" : ""}${"create" in tab && tab.create ? " bottom-nav-create" : ""}`}
            aria-current={active ? "page" : undefined}
            aria-label={tab.label}
            title={tab.label}
          >
            <span className="bottom-nav-icon" aria-hidden="true">{tab.icon}</span>
          </Link>
        );
      })}
    </nav>
  );
}
