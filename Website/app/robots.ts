import type { MetadataRoute } from "next";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.needlesslyengineeredonlinenetwork.com";

export default function robots(): MetadataRoute.Robots {
  const base = SITE_URL.replace(/\/+$/, "");
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/api/episodes/*/audio", "/api/episodes/*/artwork"],
        disallow: ["/api/", "/settings", "/profile", "/subscriptions", "/login", "/mobile-connect", "/shows/new"],
      },
    ],
    sitemap: `${base}/sitemap.xml`,
  };
}
