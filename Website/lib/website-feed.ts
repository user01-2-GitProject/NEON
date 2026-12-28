// Episodes made in the NEON app, added to a show's hand-made podcast feed.
//
// Rarely Make History and Never Hurt a Fly are on Apple Podcasts under their
// old addresses (/<show>/feed.xml), which list only the episodes built by hand.
// Apple keeps reading those addresses, so an episode the app made was on the
// website but never reached Apple. The feed route adds them with this file.
//
// Safe for listeners: feed addresses and the ids of episodes already in a feed
// never change, and an episode in both places is listed once (the hand-made one).
import { episodeArtwork } from "@/lib/episode-art";
import { PUBLIC_SITE_ORIGIN } from "@/lib/legacy-feeds";

// Only shows the app now makes. Diamond Hands, District Daily Dose and 4 Season
// Parenting are still built by hand, so nothing from the app may slip into them.
const WEBSITE_FED_SHOWS: Record<string, string> = {
  "rarely-make-history": "d2d90acd-7d69-4d19-83b8-3dfaa3236129",
  "never-hurt-a-fly": "f6f1d1e2-af6e-482a-8a76-38103f1f8e73",
};

export type WebsiteEpisode = {
  id: string;
  title: string;
  show_notes: string;
  byte_size: number;
  duration_seconds: number | null;
  published_at: string;
  image_url: string | null;
  default_art: string | null;
};

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

const AUDIO_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.mp3$/;

export function websiteFedShowId(show: string): string | null {
  return Object.hasOwn(WEBSITE_FED_SHOWS, show) ? WEBSITE_FED_SHOWS[show] : null;
}

/** Every live app-made episode for this show. A database error throws on purpose (see the route). */
export async function websiteEpisodes(db: SqlFn, show: string): Promise<WebsiteEpisode[]> {
  const showId = websiteFedShowId(show);
  if (!showId) return [];
  return (await db`
    select e.id, e.title, e.show_notes, e.byte_size, e.duration_seconds, e.published_at, e.image_url,
           s.default_episode_art_url as default_art
    from episodes e join shows s on s.id = e.show_id
    where s.id = ${showId} and s.is_active and e.status = 'published'
      and e.audio_url is not null and e.byte_size > 0 and e.published_at is not null
    order by e.published_at desc
  `) as WebsiteEpisode[];
}

/** For /<show>/episodes/<episode id>.mp3: the app's own audio address, or null when it isn't a live episode of this show. */
export async function websiteAudio(db: SqlFn, show: string, path: string[]): Promise<{ id: string; token: string } | null> {
  const showId = websiteFedShowId(show);
  const id = path.length === 2 && path[0] === "episodes" ? path[1].match(AUDIO_FILE)?.[1] : undefined;
  if (!showId || !id) return null;
  const rows = (await db`
    select s.rss_token from episodes e join shows s on s.id = e.show_id
    where e.id = ${id} and s.id = ${showId} and s.is_active and e.status = 'published'
  `) as { rss_token: string }[];
  return rows[0] ? { id, token: rows[0].rss_token } : null;
}

const xml = (value: string) => value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&apos;");

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const plain = (value: string) => value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos));/gi, (_, dec, hex, name) =>
    name ? ENTITIES[name.toLowerCase()] : String.fromCodePoint(dec ? Number(dec) : parseInt(hex, 16)));

const tag = (text: string, name: string) => plain(text.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] ?? "").trim();
const dateOf = (item: string) => Date.parse(tag(item, "pubDate")) || 0;

/** "Rarely Make History: Sacagawea" and "Sacagawea" are the same episode. */
function titleKey(title: string, showTitle: string): string {
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const show = key(showTitle);
  const full = key(title);
  return show && full.startsWith(`${show} `) ? full.slice(show.length + 1) : full;
}

/** Add the app-made episodes a hand-made feed is missing, newest first. Items already there are left untouched. */
export function addWebsiteEpisodes(body: string, show: string, episodes: WebsiteEpisode[]): string {
  const items = body.match(/<item>[\s\S]*?<\/item>/g) ?? [];
  const firstItem = body.indexOf("<item>");
  const head = firstItem === -1 ? body : body.slice(0, firstItem);
  const showTitle = tag(head.replace(/<image>[\s\S]*?<\/image>/, ""), "title");
  const guids = new Set(items.map((item) => tag(item, "guid")));
  const titles = new Set(items.map((item) => titleKey(tag(item, "title"), showTitle)));

  const missing = episodes.filter((e) => !guids.has(e.id) && !titles.has(titleKey(e.title, showTitle)));
  if (missing.length === 0) return body;

  const added = missing.map((e) => {
    const prefixed = titleKey(e.title, showTitle) === titleKey(e.title, "") ? `${showTitle}: ${e.title}` : e.title;
    const art = episodeArtwork(e) ?? e.default_art;
    return [
      "<item>",
      `<title>${xml(prefixed)}</title>`,
      `<description>${xml(e.show_notes)}</description>`,
      `<pubDate>${new Date(e.published_at).toUTCString()}</pubDate>`,
      `<enclosure url="${PUBLIC_SITE_ORIGIN}/${show}/episodes/${e.id}.mp3" length="${e.byte_size}" type="audio/mpeg"/>`,
      `<guid isPermaLink="false">${xml(e.id)}</guid>`,
      ...(e.duration_seconds ? [`<itunes:duration>${Math.floor(e.duration_seconds)}</itunes:duration>`] : []),
      "<itunes:episodeType>full</itunes:episodeType>",
      ...(art ? [`<itunes:image href="${xml(new URL(art, PUBLIC_SITE_ORIGIN).href)}"/>`] : []),
      "</item>",
    ].join("\n      ");
  });

  const all = [...items, ...added]
    .map((item, order) => ({ item, order, at: dateOf(item) }))
    .sort((a, b) => b.at - a.at || a.order - b.order)
    .map(({ item }) => item)
    .join("\n    ");
  const end = items.length ? body.lastIndexOf("</item>") + "</item>".length : body.lastIndexOf("</channel>");
  return (items.length ? head : body.slice(0, end)) + all + body.slice(end);
}
