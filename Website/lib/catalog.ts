import { artworkPath } from "@/lib/cover";
import type { BrowseShow, FeedEpisode } from "../../shared/api-types";

export type { BrowseShow, FeedEpisode } from "../../shared/api-types";
import { episodeArtwork } from "@/lib/episode-art";
import { parseCorrections } from "@/lib/corrections";
// JSON catalogue for the native app (Phase 3b). Same data as the /browse and
// /subscriptions pages, plus stream URLs the app can play without a cookie.

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;



// Audio stored behind our own stream route is public only with the show's
// rss_token (?feed=), the same capability /feed and /listen use. Absolute
// CDN URLs pass through untouched.
export function publicAudioPath(audioUrl: string | null, rssToken: string): string | null {
  if (!audioUrl) return null;
  try {
    const url = new URL(audioUrl, "http://app.local");
    if (!/^\/api\/episodes\/[^/]+\/audio$/.test(url.pathname)) return audioUrl;
    url.searchParams.set("feed", rssToken);
    return audioUrl.startsWith("/") ? `${url.pathname}${url.search}` : url.href;
  } catch {
    return audioUrl;
  }
}

// shows.image_url arrives with migration 009. The catalog reads it through
// to_jsonb(), which yields null while the column doesn't exist yet, so these
// queries work whether the code or the migration ships first.
export async function listBrowse(db: SqlFn, email: string): Promise<BrowseShow[]> {
  const rows = (await db`
    select s.id, s.title, s.description, s.rss_token,
           coalesce(s.is_official, false) as is_official,
           s.image_url as image_url,
           count(e.id) filter (where e.status = 'published') as published_count,
           max(e.published_at) as latest_at,
           exists (
             select 1 from subscriptions sub
             where sub.show_id = s.id and sub.subscriber_email = ${email}
           ) as following
    from shows s
    left join episodes e on e.show_id = s.id
    where s.is_active
    group by s.id
    having count(e.id) filter (where e.status = 'published') > 0
    order by latest_at desc nulls last
  `) as BrowseShow[];
  return rows.map((r) => ({
    ...r,
    image_url: artworkPath(r),
    published_count: Number(r.published_count),
    following: Boolean(r.following),
    is_official: Boolean(r.is_official),
  }));
}

export async function listFollowingFeed(db: SqlFn, email: string, limit = 100): Promise<FeedEpisode[]> {
  const capped = Math.max(1, Math.min(200, Math.floor(limit) || 100));
  const rows = (await db`
    select e.id, e.title, e.published_at, e.audio_url, e.image_url, e.corrections,
           s.id as show_id, s.title as show_title, s.rss_token,
           s.image_url as show_image_url,
           coalesce(s.is_official, false) as show_is_official
    from episodes e
    join shows s on s.id = e.show_id
    join subscriptions sub on sub.show_id = s.id
    where sub.subscriber_email = ${email} and e.status = 'published'
    order by e.published_at desc nulls last, e.created_at desc
    limit ${capped}
  `) as (Omit<FeedEpisode, "corrections"> & { corrections: string | null })[];
  return rows.map((r) => ({
    ...r,
    corrections: parseCorrections(r.corrections),
    image_url: episodeArtwork(r),
    show_image_url: artworkPath({ id: r.show_id, title: r.show_title, image_url: r.show_image_url }),
    show_is_official: Boolean(r.show_is_official),
    audio_url: publicAudioPath(r.audio_url, r.rss_token),
  }));
}

export type ShowDetail = {
  show: { id: string; title: string; description: string | null; rss_token: string; image_url: string | null; is_official: boolean };
  episodes: FeedEpisode[];
};

// One show's published episodes, looked up by its rss_token (the same handle /listen uses).
export async function getShowByToken(db: SqlFn, rssToken: string): Promise<ShowDetail | null> {
  const rows = (await db`
    with selected_show as (
      select id, title, description, rss_token, image_url, coalesce(is_official, false) as is_official
      from shows where rss_token = ${rssToken} and is_active limit 1
    ), recent_episodes as (
      select e.id, e.title, e.published_at, e.created_at, e.audio_url, e.image_url, e.corrections
      from episodes e join selected_show s on s.id = e.show_id
      where e.status = 'published'
      order by e.published_at desc nulls last, e.created_at desc
      limit 200
    )
    select s.*, e.id as episode_id, e.title as episode_title,
      e.published_at, e.audio_url, e.image_url as episode_image_url, e.corrections
    from selected_show s left join recent_episodes e on true
    order by e.published_at desc nulls last, e.created_at desc
  `) as (ShowDetail["show"] & {
    episode_id: string | null; episode_title: string | null; published_at: string | null;
    audio_url: string | null; episode_image_url: string | null; corrections: string | null;
  })[];
  const first = rows[0];
  if (!first) return null;
  const show: ShowDetail["show"] = {
    id: first.id, title: first.title, description: first.description, rss_token: first.rss_token,
    image_url: artworkPath(first), is_official: Boolean(first.is_official),
  };
  return {
    show,
    episodes: rows.flatMap((row) => {
      if (row.episode_id === null) return [];
      return [{
        id: row.episode_id, title: row.episode_title ?? "", published_at: row.published_at,
        corrections: parseCorrections(row.corrections),
        image_url: episodeArtwork({ id: row.episode_id, image_url: row.episode_image_url }),
        show_id: show.id,
        show_title: show.title,
        rss_token: show.rss_token,
        show_image_url: show.image_url,
        show_is_official: show.is_official,
        audio_url: publicAudioPath(row.audio_url, show.rss_token),
      }];
    }),
  };
}
