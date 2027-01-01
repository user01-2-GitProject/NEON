import { FEED_EPISODE_CAP } from "@/lib/feed-cap";

// Public podcast feeds from the old site: /<show>/feed.xml plus the episode
// audio and artwork they reference (/<show>/episodes/*.mp3, /<show>/art/*, ...).
// The files are still produced by the Cloudflare Pages "neon-feeds" project at
// neon-feeds.pages.dev. Website proxies them so every URL a subscriber sees is on
// our own domain. Retire LEGACY_FEED_UPSTREAM once the publisher writes into
// Website directly.

export const LEGACY_SHOWS = [
  "the-going-rate",
  "district-daily-dose",
  "501-diamond-hands",
  "never-hurt-a-fly",
  "rarely-make-history",
  "four-season-parenting",
  "unsuspected-killers",
] as const;
export type LegacyShow = (typeof LEGACY_SHOWS)[number];

export const LEGACY_FEED_UPSTREAM = "https://neon-feeds.pages.dev";
export const PUBLIC_SITE_ORIGIN = "https://www.needlesslyengineeredonlinenetwork.com";

const SHOW_SET = new Set<string>(LEGACY_SHOWS);
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function isLegacyShow(slug: string): slug is LegacyShow {
  return SHOW_SET.has(slug);
}

/** True for any path under a legacy show (used by middleware to skip sign-in). */
export function isLegacyPublicPath(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? "";
  return isLegacyShow(first) && pathname.length > first.length + 2;
}

/** Upstream URL for /<show>/<...path>, or null if the path is not allowed. */
export function legacyUpstreamUrl(show: string, path: string[], upstream = LEGACY_FEED_UPSTREAM): string | null {
  if (!isLegacyShow(show) || path.length === 0) return null;
  if (!path.every((segment) => SEGMENT.test(segment) && !segment.includes(".."))) return null;
  return `${upstream}/${show}/${path.join("/")}`;
}

/** Point every upstream URL in a feed at our own domain. Everything else (GUIDs included) is unchanged. */
export function rewriteLegacyFeed(body: string, origin = PUBLIC_SITE_ORIGIN, upstream = LEGACY_FEED_UPSTREAM): string {
  // Also catch the retired neon.pawating.com host in files published before the move.
  const hosts = [upstream.replace(/^https?:\/\//, ""), "neon.pawating.com"].map((h) => h.replace(/\./g, "\\."));
  return body.replace(new RegExp(`https?://(?:${hosts.join("|")})(?=[/"'<\\s])`, "g"), origin);
}

const CAPPED_LEGACY_SHOWS = new Set<string>([
  "501-diamond-hands",
  "district-daily-dose",
  "four-season-parenting",
  "rarely-make-history",
]);

export function capLegacyFeed(body: string, show: string): string {
  if (!CAPPED_LEGACY_SHOWS.has(show)) return body;
  let kept = 0;
  return body.replace(/<item>[\s\S]*?<\/item>/g, (item) => (++kept <= FEED_EPISODE_CAP ? item : ""));
}

export function looksLikeFeed(contentType: string | null, body: string): boolean {
  return /xml/i.test(contentType ?? "") && /<rss[\s>]/.test(body.slice(0, 2000));
}
