import type { MetadataRoute } from "next";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.needlesslyengineeredonlinenetwork.com";

// Pages a signed-out visitor (or crawler) can open; middleware lets these through.
const PUBLIC_PAGES = ["/about", "/privacy", "/terms"];

export default function sitemap(): MetadataRoute.Sitemap {
  const base = SITE_URL.replace(/\/+$/, "");
  const pages: MetadataRoute.Sitemap = PUBLIC_PAGES.map((path) => ({
    url: `${base}${path}`,
    changeFrequency: "monthly",
    priority: path === "/about" ? 0.8 : 0.3,
  }));

  // Show pages are not listed: /shows/[id] needs sign-in and /listen/<token>
  // would publish the private feed token. Public /<show>/feed.xml routes are
  // the discoverable face of a show.
  return pages;
}
