import { genreIncludesShow } from "@/lib/genres";

type Genre = Parameters<typeof genreIncludesShow>[0];
type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type GenreEpisode = {
  id: string;
  title: string;
  show_id: string;
  show_title: string;
  show_image_url: string | null;
  audio_url: string | null;
  published_at: string | null;
  rss_token: string;
};

export async function getGenreEdition(sql: Sql, genre: Genre) {
  const empty = { lead: null, episodes: [], network: [] };
  if (!genre.shows.length && !genre.showIds?.length) return empty;

  const latest = (await sql`
    select s.id as show_id, s.title as show_title, s.image_url as show_image_url,
           s.rss_token, e.id, e.title, e.audio_url, e.published_at
    from shows s
    join episodes e on e.id = (
      select id from episodes
      where show_id = s.id and status = 'published'
      order by published_at desc nulls last, created_at desc, id desc
      limit 1
    )
    where s.is_active and s.is_public
    order by e.published_at desc nulls last, e.created_at desc, e.id desc
  `) as GenreEpisode[];
  const matches = (item: GenreEpisode) => genreIncludesShow(genre, { id: item.show_id, title: item.show_title });
  const desk = latest.filter(matches);
  const lead = desk.find((episode) => episode.audio_url) ?? desk[0] ?? null;

  return {
    lead,
    episodes: desk.filter((episode) => episode.id !== lead?.id),
    network: genre.slug === "news" ? latest.filter((item) => !matches(item)).slice(0, 6) : [],
  };
}
