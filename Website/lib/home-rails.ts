// One payload for the four Spotify-style shelves on the home page. The page
// reads it straight from the DB; /api/browse?rails=1 exposes the same shape in
// a single HTTP call. Only active shows with published episodes appear, and
// every image goes through artworkPath() so no outside URL reaches the page.

import type { Cadence } from "@/lib/cadence";
import { artworkPath } from "@/lib/cover";
import { episodeArtwork } from "@/lib/episode-art";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type RailShow = {
  id: string;
  title: string;
  description: string | null;
  cadence: Cadence;
  air_days: number[] | null;
  target_minutes: number;
  is_official: boolean;
  image_url: string;
  episode_count: number;
  latest_at: string | null;
};

export type RailEpisode = {
  id: string;
  title: string;
  show_id: string;
  show_title: string;
  is_official: boolean;
  image_url: string;
  published_at: string | null;
  /** First lines of the show notes, for cards with room to say what it's about. */
  summary?: string;
};

/** One tile per active show for the home carousel: its newest episode, or the show itself before its first one. */
export type ShowTile = {
  show_id: string;
  show_title: string;
  episode_id: string | null;
  episode_title: string | null;
  published_at: string | null;
  image_url: string;
  genres: string[];
  is_official: boolean;
};

export type HomeRails = {
  your_shows: RailShow[];
  official: RailShow[];
  fresh_episodes: RailEpisode[];
  everything: RailShow[];
  /** Only when asked for (the website home page's lead carousel). */
  show_tiles?: ShowTile[];
};

type TileRow = {
  is_official?: boolean | number | null;
  show_id: string;
  show_title: string;
  show_image_url: string | null;
  genres: string[] | string | null;
  episode_id: string | null;
  episode_title: string | null;
  episode_image_url: string | null;
  default_episode_art_url: string | null;
  published_at: string | null;
};

function tileGenres(value: TileRow["genres"]): string[] {
  if (Array.isArray(value)) return value.filter((g): g is string => typeof g === "string");
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter((g): g is string => typeof g === "string") : [];
    } catch {
      return [];
    }
  }
  return [];
}

type ShowRow = Omit<RailShow, "image_url" | "is_official" | "episode_count"> & {
  image_url?: string | null;
  is_official?: boolean | null;
  episode_count?: number | string | null;
};

function asShow(row: ShowRow): RailShow {
  return {
    ...row,
    // artworkPath falls back to the generated cover when image_url is empty.
    image_url: artworkPath({ id: row.id, title: row.title, image_url: row.image_url ?? null }),
    is_official: Boolean(row.is_official),
    episode_count: Number(row.episode_count ?? 0),
  };
}

export async function getHomeRails(db: SqlFn, email: string | null, limits: {
  shows?: number;
  episodes?: number;
  /** Add one tile per active show (the home page's lead carousel). */
  tiles?: boolean;
} = {}): Promise<HomeRails> {
  const showCap = Math.max(1, Math.min(48, Math.floor(limits.shows ?? 24) || 24));
  const episodeCap = Math.max(1, Math.min(48, Math.floor(limits.episodes ?? 12) || 12));

  const [yourShows, official, fresh, everything, tiles] = await Promise.all([
    email
      ? (async () => {
          const rows = (await db`
            select s.id, s.title, s.description, s.cadence, s.air_days, s.target_minutes,
              coalesce(s.is_official, false) as is_official,
              s.image_url as image_url,
              count(e.id) filter (where e.status = 'published') as episode_count,
              max(e.published_at) as latest_at
            from shows s
            left join episodes e on e.show_id = s.id
            where s.is_active
              and exists (
                select 1 from subscriptions sub
                where sub.show_id = s.id and sub.subscriber_email = ${email}
              )
            group by s.id
            having count(e.id) filter (where e.status = 'published') > 0
            order by latest_at desc nulls last, s.title asc
            limit ${showCap}
          `) as ShowRow[];
          return rows.map(asShow);
        })()
      : Promise.resolve([] as RailShow[]),
    (async () => {
      const rows = (await db`
        select s.id, s.title, s.description, s.cadence, s.air_days, s.target_minutes,
          coalesce(s.is_official, false) as is_official,
          s.image_url as image_url,
          count(e.id) filter (where e.status = 'published') as episode_count,
          max(e.published_at) as latest_at
        from shows s
        left join episodes e on e.show_id = s.id
        where s.is_active and coalesce(s.is_official, false)
        group by s.id
        having count(e.id) filter (where e.status = 'published') > 0
        order by latest_at desc nulls last, s.title asc
        limit ${showCap}
      `) as ShowRow[];
      return rows.map(asShow);
    })(),
    (async () => {
      const rows = (await db`
        select e.id, e.title, e.published_at, s.id as show_id, s.title as show_title,
          substr(e.show_notes, 1, 280) as summary,
          coalesce(s.is_official, false) as is_official,
          s.image_url as image_url, s.default_episode_art_url, e.image_url as episode_image_url
        from episodes e
        join shows s on s.id = e.show_id
        where e.status = 'published' and s.is_active
        order by e.published_at desc nulls last, e.created_at desc
        limit ${episodeCap}
      `) as (Omit<RailEpisode, "image_url" | "is_official"> & {
        is_official?: boolean | null;
        image_url?: string | null;
        episode_image_url?: string | null;
        default_episode_art_url?: string | null;
      })[];
      // An episode's own picture wins over its show's cover.
      return rows.map(({ episode_image_url, default_episode_art_url, ...row }) => ({
        ...row,
        is_official: Boolean(row.is_official),
        image_url:
          episodeArtwork({ id: row.id, image_url: episode_image_url }) ?? default_episode_art_url ??
          artworkPath({ id: row.show_id, title: row.show_title, image_url: row.image_url ?? null }),
      }));
    })(),
    (async () => {
      const rows = (await db`
        select s.id, s.title, s.description, s.cadence, s.air_days, s.target_minutes,
          coalesce(s.is_official, false) as is_official,
          s.image_url as image_url,
          count(e.id) filter (where e.status = 'published') as episode_count,
          max(e.published_at) as latest_at
        from shows s
        left join episodes e on e.show_id = s.id
        where s.is_active
        group by s.id
        having count(e.id) filter (where e.status = 'published') > 0
        order by latest_at desc nulls last, s.title asc
        limit ${showCap}
      `) as ShowRow[];
      return rows.map(asShow);
    })(),
    !limits.tiles ? Promise.resolve(undefined) : (async () => {
      // Every active show, newest episode first; shows still waiting on their
      // first episode go last so the carousel leads with something to play.
      const rows = (await db`
        select s.id as show_id, s.title as show_title, s.image_url as show_image_url, s.default_episode_art_url, s.genres,
          coalesce(s.is_official, false) as is_official,
          e.id as episode_id, e.title as episode_title, e.image_url as episode_image_url, e.published_at
        from shows s
        left join episodes e on e.id = (
          select id from episodes
          where show_id = s.id and status = 'published'
          order by published_at desc, created_at desc, id desc
          limit 1
        )
        where s.is_active
        order by e.id is null, e.published_at desc, s.title asc
        limit 48
      `) as TileRow[];
      return rows.map((row): ShowTile => ({
        show_id: row.show_id,
        show_title: row.show_title,
        episode_id: row.episode_id,
        episode_title: row.episode_title,
        published_at: row.published_at,
        genres: tileGenres(row.genres),
        is_official: Boolean(row.is_official),
        image_url:
          (row.episode_id ? episodeArtwork({ id: row.episode_id, image_url: row.episode_image_url }) ?? row.default_episode_art_url : null) ??
          artworkPath({ id: row.show_id, title: row.show_title, image_url: row.show_image_url ?? null }),
      }));
    })(),
  ]);

  const rails: HomeRails = { your_shows: yourShows, official, fresh_episodes: fresh, everything };
  if (tiles) rails.show_tiles = tiles;
  return rails;
}
