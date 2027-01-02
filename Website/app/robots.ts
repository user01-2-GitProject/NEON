import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://needlesslyengineeredonlinenetwork.com";

export default function robots(): MetadataRoute.Robots {
  const base = SITE_URL.replace(/\/+$/, "");
  // Sign-in and account pages are deliberately NOT blocked here. They carry a
  // noindex tag, and Google can only obey a tag on a page it may open: blocking
  // them is what produced "Indexed, though blocked by robots.txt" (Dec 27 2026).
  // The sign-in guard (middleware.ts) keeps them private, not this file.
  return {
    rules: [
      {
        userAgent: "*",
        // Podcast apps fetch episode audio here (?feed=...). Keep it open.
        allow: ["/", "/api/episodes/*/audio", "/api/episodes/*/script", "/api/clips/", "/clips/"],
        disallow: ["/api/"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
