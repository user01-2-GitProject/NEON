import { sql } from "@/lib/db";
import { artworkPath } from "@/lib/cover";
import { episodeArtwork } from "@/lib/episode-art";
import { findGenre, genreIncludesShow } from "@/lib/genres";
import { feedEpisodeLimit } from "@/lib/feed-cap";
import { correctionsText, parseCorrections } from "@/lib/corrections";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ token: string }> };
type FeedEpisode = {
  corrections: string | null;
  id: string;
  title: string;
  show_notes: string;
  audio_url: string;
  byte_size: number;
  content_type: string;
  duration_seconds: number | null;
  published_at: string;
  image_url: string | null;
};
type FeedSetting = { key: string; value: string | null };

const VALID_CATEGORIES = new Set([
  "Arts", "Business", "Comedy", "Education", "Fiction", "Government", "History", "Health & Fitness",
  "Kids & Family", "Leisure", "Music", "News", "Religion & Spirituality", "Science", "Society & Culture",
  "Sports", "Technology", "True Crime", "TV & Film",
]);

const xml = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function duration(seconds: number | null): string | null {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return null;
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remainder = total % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

export async function GET(req: Request, { params }: Params) {
  const { token } = await params;
  const shows = (await sql`select * from shows where rss_token = ${token} and is_active limit 1`) as Show[];
  const show = shows[0];
  if (!show) return new Response("Not found", { status: 404 });

  // `sql` is one HTTPS round-trip per query, so awaiting the episodes and
  // then the settings serialized two round-trips on every feed fetch even
  // though the settings read depends on nothing — it only feeds the channel
  // header built below. Fire them together. Promise.all, not allSettled:
  // a failure currently throws (→ 500), and that stays the behavior.
  // The show lookup above must stay first: the episodes query needs
  // `show.id`, and a missing show short-circuits to 404 without paying for
  // either read. Perf: 3 → 2 round-trips per feed fetch, ~60 ms of
  // serialized DB wait saved at ~60 ms per round-trip.
  const [episodes, settingRows] = (await Promise.all([
    sql`
      select e.id, e.title, e.show_notes, e.corrections, e.audio_url, e.byte_size, e.image_url,
             e.audio_content_type as content_type, e.duration_seconds, e.published_at
      from episodes e
      where e.show_id = ${show.id} and e.status = 'published'
        and e.audio_url is not null and e.byte_size > 0 and e.published_at is not null
      order by e.published_at desc, e.created_at desc
      limit ${feedEpisodeLimit(show.id)}
    `,
    sql`
      select key, value from app_settings
      where key in ('rss_owner_name', 'rss_owner_email', 'rss_author', 'rss_category', 'rss_explicit')
    `,
  ])) as [FeedEpisode[], FeedSetting[]];
  const settings = Object.fromEntries(settingRows.map(({ key, value }) => [key, value || ""]));
  const ownerEmail = settings.rss_owner_email || process.env.OWNER_EMAILS?.split(",")[0]?.trim() || "";
  const ownerName = settings.rss_owner_name || show.title;
  const author = settings.rss_author || show.title;
  const sports = findGenre("sports");
  const category = sports && genreIncludesShow(sports, show) ? "Sports" : VALID_CATEGORIES.has(settings.rss_category) ? settings.rss_category : "Technology";
  const explicit = settings.rss_explicit === "true" ? "true" : "false";

  const fwdHost = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const fwdProto = req.headers.get("x-forwarded-proto") ?? "https";
  const origin = fwdHost ? `${fwdProto}://${fwdHost}` : new URL(req.url).origin;
  const feedUrl = new URL(`/feed/${token}`, origin).href;
  // Episodes are numbered oldest = 1 in <itunes:episode>, so titles never
  // need "Episode 12:" in them (Apple asks for the number in the tag).
  const items = episodes.map((episode, index) => {
    const episodeNumber = episodes.length - index;
    const audio = new URL(episode.audio_url, origin);
    const episodeDuration = duration(episode.duration_seconds);
    const episodeArt = episodeArtwork(episode) ?? show.default_episode_art_url;
    if (audio.origin === origin && /^\/api\/episodes\/[^/]+\/audio$/.test(audio.pathname)) {
      audio.searchParams.set("feed", token);
    }
    return `<item>
      <title>${xml(episode.title)}</title>
      <description>${xml([correctionsText(parseCorrections(episode.corrections)), episode.show_notes].filter(Boolean).join("\n\n"))}</description>
      <pubDate>${new Date(episode.published_at).toUTCString()}</pubDate>
      <guid isPermaLink="false">${xml(episode.id)}</guid>
      <enclosure url="${xml(audio.href)}" length="${episode.byte_size}" type="audio/mpeg" />
      <itunes:title>${xml(episode.title)}</itunes:title>
      <itunes:episode>${episodeNumber}</itunes:episode>
      <itunes:episodeType>full</itunes:episodeType>
      <itunes:explicit>${explicit}</itunes:explicit>
      ${episodeDuration == null ? "" : `<itunes:duration>${episodeDuration}</itunes:duration>`}
      ${episodeArt ? `<itunes:image href="${xml(new URL(episodeArt, origin).href)}" />` : ""}
    </item>`;
  }).join("\n");

  const description = show.description || show.title;
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(show.title)}</title>
    <link>${xml(feedUrl)}</link>
    <description>${xml(description)}</description>
    <language>en-us</language>
    <itunes:author>${xml(author)}</itunes:author>
    <itunes:image href="${xml(new URL(artworkPath(show), origin).href)}" />
    <itunes:category text="${xml(category)}" />
    <itunes:explicit>${explicit}</itunes:explicit>
    <itunes:type>episodic</itunes:type>
    <itunes:owner>
      <itunes:name>${xml(ownerName)}</itunes:name>
      <itunes:email>${xml(ownerEmail)}</itunes:email>
    </itunes:owner>
    <itunes:summary>${xml(description)}</itunes:summary>
    <atom:link href="${xml(feedUrl)}" rel="self" type="application/rss+xml" />
    ${items}
  </channel>
</rss>`;

  return new Response(body, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=300",
    },
  });
}
