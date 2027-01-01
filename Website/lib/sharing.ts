// What may leave NEON: the one place that decides whether an episode or a show
// can be shared, previewed or played on another website.
//
// The rule: the show is up (shows.is_active) and the episode is published.
// Drafts, scheduled episodes and hidden shows answer exactly like ones that
// don't exist. When private shows are built, their rule goes into the two
// "where" lines below and every player, preview, QR code and feed link obeys.
//
// Switching embedding off (shows.embeds_off) only stops the players: the
// show's own page and its previews carry on.
import { publicAudioPath } from "@/lib/catalog";
import { artworkPath, hashString } from "@/lib/cover";
import type { EmbedEpisode } from "@/lib/embed-page";
import { LIVE_ID, SITE_ORIGIN, pagePath, shareArtPath, type ShareKind, type ShareTarget } from "@/lib/share-links";
import { resolvedPublicFeedPath } from "@/lib/show-slug";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** Episodes a show's player lists. The rest are a tap away on NEON. */
export const LIST_LENGTH = 20;

type ShowRow = {
  show_id: string;
  show_title: string;
  description: string | null;
  rss_token: string;
  show_image_url: string | null;
  default_episode_art_url: string | null;
  apple_podcasts_url: string | null;
  spotify_url: string | null;
  slug?: string | null;
  is_active?: boolean | number;
};
type EpisodeRow = { id: string; title: string; show_notes: string | null; audio_url: string | null; duration_seconds: number | null; image_url: string | null };

export type SharedEpisode = EpisodeRow & ShowRow;
export type SharedShow = ShowRow & { episodes: EpisodeRow[] };

/** NEON's public address. A test copy gives its own, so its links and players work there. */
export function shareOrigin(req: Request): string {
  const host = req.headers.get("host") ?? new URL(req.url).host;
  if (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)) return `http://${host}`;
  return host.endsWith(".workers.dev") ? `https://${host}` : SITE_ORIGIN;
}

/** The start of the show notes as one plain line. */
export function shortNote(notes: string | null | undefined, max = 160): string {
  const first = (notes ?? "").split("\n").map((l) => l.replace(/^[\s#>*•-]+/, "").replace(/[*_`]+/g, "").trim()).find(Boolean) ?? "";
  return first.length > max ? `${first.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : first;
}

export async function findEpisode(db: SqlFn, id: string): Promise<SharedEpisode | null> {
  if (!UUID.test(id)) return null;
  const rows = (await db`
    select e.id, e.title, e.show_notes, e.audio_url, e.duration_seconds, e.image_url,
           s.id as show_id, s.title as show_title, s.description, s.rss_token, s.image_url as show_image_url,
           s.default_episode_art_url, s.apple_podcasts_url, s.spotify_url, s.slug, s.is_active
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id.toLowerCase()} and e.status = 'published' and s.is_active
  `) as SharedEpisode[];
  return rows[0] ?? null;
}

export async function findShow(db: SqlFn, id: string, length = LIST_LENGTH): Promise<SharedShow | null> {
  if (!UUID.test(id)) return null;
  const [shows, episodes] = await Promise.all([
    db`
      select id as show_id, title as show_title, description, rss_token, image_url as show_image_url,
             default_episode_art_url, apple_podcasts_url, spotify_url, slug, is_active
      from shows s where s.id = ${id.toLowerCase()} and s.is_active
    ` as Promise<ShowRow[]>,
    db`
      select e.id, e.title, e.show_notes, e.audio_url, e.duration_seconds, e.image_url
      from episodes e join shows s on s.id = e.show_id
      where s.id = ${id.toLowerCase()} and s.is_active and e.status = 'published' and e.audio_url is not null
      order by e.published_at desc nulls last, e.created_at desc
      limit ${length}
    ` as Promise<EpisodeRow[]>,
  ]);
  return shows[0] ? { ...shows[0], episodes } : null;
}

/** What plays after an episode: the rest of its show's list, newest first, the
 * same order as the show's page and its players. Empty for one that can't be shared. */
export async function upNext(db: SqlFn, id: string, count = 10): Promise<SharedEpisode[]> {
  const current = await findEpisode(db, id);
  if (!current) return [];
  const { episodes = [] } = (await findShow(db, current.show_id, 200)) ?? {};
  const place = episodes.findIndex((e) => e.id === current.id);
  return place < 0 ? [] : episodes.slice(place + 1, place + 1 + count).map((e) => ({ ...current, ...e }));
}

/** The show behind a /listen link, which carries the feed's key instead of an id. */
export async function showIdForToken(db: SqlFn, token: string): Promise<string | null> {
  const rows = (await db`select id from shows where rss_token = ${token} and is_active limit 1`) as { id: string }[];
  return rows[0]?.id ?? null;
}

/** Has the show's maker stopped other sites from playing it? No before migration 0027. */
export async function embedsOff(db: SqlFn, showId: string): Promise<boolean> {
  try {
    const rows = (await db`select embeds_off from shows where id = ${showId}`) as { embeds_off: number | boolean }[];
    return Boolean(rows[0]?.embeds_off);
  } catch (err) {
    if (/no such column/i.test(err instanceof Error ? err.message : String(err))) return false;
    throw err;
  }
}

type CoverRow = Pick<ShowRow, "show_id" | "show_title" | "show_image_url">;
const showArt = (row: CoverRow) => artworkPath({ id: row.show_id, title: row.show_title, image_url: row.show_image_url });

/** These two change with the words and the picture on the share card. */
export function episodeVersion(row: CoverRow & Pick<SharedEpisode, "title" | "image_url" | "default_episode_art_url">): string {
  return hashString([row.title, row.show_title, row.image_url, row.default_episode_art_url, showArt(row)].join("|")).toString(36);
}

export function showVersion(row: CoverRow): string {
  return hashString([row.show_title, showArt(row)].join("|")).toString(36);
}

/** Where an episode's file is saved from: published ones on NEON's own storage, the same people the feed lets in. */
export function downloadPath(audioUrl: string | null, rssToken: string): string | null {
  // An older row can hold the whole address of its own file.
  const audio = publicAudioPath(audioUrl?.replace(/^https:\/\/(www\.)?needlesslyengineeredonlinenetwork\.com(?=\/api\/)/, "") ?? null, rssToken);
  return audio?.startsWith("/api/episodes/") ? `${audio}&download=1` : null;
}

/** One episode, ready for a player. Null when it has no audio yet. */
export function embedEpisode(row: SharedEpisode, origin: string): EmbedEpisode | null {
  const audio = publicAudioPath(row.audio_url, row.rss_token);
  if (!audio) return null;
  return {
    id: row.id,
    title: row.title,
    // The tag is how plays on other sites are counted (lib/plays.ts).
    src: audio.startsWith("/api/episodes/") ? `${audio}&src=embed` : audio,
    art: shareArtPath("episode", row.id, "square", episodeVersion(row)),
    href: `${origin}${pagePath("episode", row.id)}`,
    note: shortNote(row.show_notes),
    seconds: row.duration_seconds,
  };
}

const feedOf = async (db: SqlFn, row: ShowRow, origin: string) => ({
  url: `${origin}${await resolvedPublicFeedPath(db, { id: row.show_id, slug: row.slug, title: row.show_title, rss_token: row.rss_token, is_active: row.is_active ?? true })}`,
  apple: row.apple_podcasts_url,
  spotify: row.spotify_url,
});

/** Everything lib/share-links.ts needs to build a menu, or null when it can't be shared. */
export async function shareTarget(db: SqlFn, kind: ShareKind, id: string, origin: string): Promise<ShareTarget | null> {
  if (kind === "live") {
    return { kind, id: LIVE_ID, title: "NEON Live", show: null, description: "NEON's own station.", version: "1", seconds: null, feed: null, embeds: true };
  }
  if (kind === "episode") {
    const row = await findEpisode(db, id);
    if (!row) return null;
    const file = downloadPath(row.audio_url, row.rss_token);
    return {
      kind, id: row.id, title: row.title, show: { id: row.show_id, title: row.show_title },
      description: shortNote(row.show_notes), version: episodeVersion(row), seconds: row.duration_seconds,
      feed: await feedOf(db, row, origin), embeds: Boolean(row.audio_url) && !(await embedsOff(db, row.show_id)),
      download: file && `${origin}${file}`,
    };
  }
  const row = await findShow(db, id);
  if (!row) return null;
  return {
    kind, id: row.show_id, title: row.show_title, show: null, description: shortNote(row.description), version: showVersion(row),
    seconds: null, feed: await feedOf(db, row, origin), embeds: !(await embedsOff(db, row.show_id)),
  };
}
