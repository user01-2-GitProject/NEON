import { normaliseTitle } from "@/lib/show-title";

type Genre = { slug: string; label: string; heading?: string; shows: string[]; showIds?: string[] };

const GLOBAL_NEWS_ID = "02a8551c-577e-4921-81c3-4eccd7ea485b";
const USA_NEWS_ID = "dd30f3dd-fd66-4186-9c21-699dc94179f4";
export const GENRES: Genre[] = [
  { slug: "news", label: "News", showIds: [USA_NEWS_ID, GLOBAL_NEWS_ID], shows: ["5W News USA", "5W USA News", "5W News — USA Edition", "5W News Global", "5W Global News", "5W News — Global Edition"] },
  { slug: "sports", label: "Sports", shows: ["District Daily Dose", "You Play to Win the Game"] },
  { slug: "comedy", label: "Comedy", shows: [] },
  { slug: "tech", label: "Tech", shows: [] },
  { slug: "entertainment", label: "Entertainment", shows: [] },
  { slug: "true-crime", label: "True Crime", shows: ["Never Hurt a Fly", "Unsuspected Killers"] },
  { slug: "global", label: "Global", showIds: [GLOBAL_NEWS_ID], shows: ["5W News Global", "5W Global News", "5W News — Global Edition"] },
  { slug: "home-and-garden", label: "H&G", heading: "Home & Garden", shows: [] },
  { slug: "history", label: "History", shows: ["Rarely Make History"] },
  { slug: "money", label: "Money", shows: ["5:01 Diamond Hands", "The Going Rate"] },
  { slug: "parenting", label: "Parenting", shows: ["4 Season Parenting", "4 Seasons Parenting"] },
  { slug: "opinion", label: "Opinion", shows: [] },
];

export function findGenre(slug: string) {
  return GENRES.find((genre) => genre.slug === slug);
}

export function genreIncludesShow(genre: Genre, show: { id: string; title: string; genres?: string[] | null }): boolean {
  return Boolean(show.genres?.includes(genre.slug))
    || Boolean(genre.showIds?.includes(show.id))
    || genre.shows.some((title) => normaliseTitle(title) === normaliseTitle(show.title));
}
