"use client";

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

// Ask NEON (search + help making a show) sits on top of the All page.
const askTab = {
  label: "Ask NEON",
  href: "/browse",
  icon: (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" />
      <path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.5-1.5 1-1.5 2" />
      <path d="M12 16.5h.01" />
    </svg>
  ),
};

const liveTab = {
  label: "LIVE",
  href: "/live",
  live: true,
  icon: (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
      <circle cx="14" cy="14" r="6" fill="currentColor" />
      <circle cx="14" cy="14" r="10" stroke="currentColor" strokeWidth="1.5" opacity="0.5" />
      <circle cx="14" cy="14" r="13" stroke="currentColor" strokeWidth="1" opacity="0.25" />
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
  label: "Create",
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

  if (pathname?.startsWith("/login") || pathname?.startsWith("/mobile-connect")) return null;

  // Create is the product, so everyone sees it; Profile lives on the header avatar.
  const tabs = [homeTab, askTab, liveTab, libraryTab, createTab];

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
            className={`bottom-nav-tab${active ? " bottom-nav-active" : ""}${"live" in tab && tab.live ? " bottom-nav-live" : ""}${"create" in tab && tab.create ? " bottom-nav-create" : ""}`}
            aria-current={active ? "page" : undefined}
          >
            <span className="bottom-nav-icon">{tab.icon}</span>
            <span className="bottom-nav-label">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
