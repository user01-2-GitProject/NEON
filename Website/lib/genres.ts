import { normaliseTitle } from "@/lib/show-title";

type Genre = { slug: string; label: string; heading?: string; description: string; shows: string[]; showIds?: string[] };

export const GLOBAL_NEWS_ID = "666f2f19-196a-4344-aa20-3d386b1c3d8e";
export const USA_NEWS_ID = "daa2989a-5dea-43a4-ac15-e14135490f33";
const FIVEW_IDS = new Set([USA_NEWS_ID, GLOBAL_NEWS_ID]);

export function isFiveWShow(showId: string): boolean {
  return FIVEW_IDS.has(showId);
}

export function showHref(showId: string): string {
  return isFiveWShow(showId) ? "/5w" : `/shows/${showId}`;
}
export const GENRES: Genre[] = [
  { slug: "news", label: "News", description: "The NEON network bulletin: daily 5W news editions answering who, what, when, where, why and how, plus markets and Washington sports.", showIds: [USA_NEWS_ID, GLOBAL_NEWS_ID], shows: ["5W News USA", "5W USA News", "5W News — USA Edition", "5W News Global", "5W Global News", "5W News — Global Edition", "5:01 Diamond Hands", "The Going Rate"] },
  { slug: "sports", label: "Sports", description: "Washington sports podcasts from NEON: District Daily Dose on the Skins, Bullets, Caps and Nats, YOU PLAY TO WIN THE GAME, and Sports Card Trends.", shows: ["District Daily Dose", "You Play to Win the Game", "Sports Card Trends"] },
  { slug: "comedy", label: "Comedy", description: "Comedy podcasts on NEON, the Needlessly Engineered Online Network: openly AI-made shows researched, written and voiced by robots under one human owner.", shows: [] },
  { slug: "tech", label: "Sci-Tech", heading: "Science, Tech & Space", description: "Science, tech and space podcasts from NEON: The Prompt Desk and the network's AI-made coverage of the tools, models and machines changing how things get made.", shows: [] },
  { slug: "entertainment", label: "Media", description: "Media and entertainment podcasts from NEON: Booked and Cooked and the network's openly AI-made shows on film, books and the business of making things.", shows: [] },
  { slug: "true-crime", label: "Justice", description: "True crime podcasts from NEON: Never Hurt a Fly tells the cases where the victims were people nobody was supposed to miss, researched and voiced by AI.", shows: ["Never Hurt a Fly", "Unsuspected Killers"] },
  { slug: "global", label: "Global", description: "Global news podcasts from NEON: the 5W Global edition answers who, what, when, where, why and how for the day's world stories, every day.", showIds: [GLOBAL_NEWS_ID], shows: ["5W News Global", "5W Global News", "5W News — Global Edition"] },
  { slug: "history", label: "History", description: "History podcasts from NEON: Rarely Make History tells the lives of women history nearly skipped, from Sacagawea to Hürrem Sultan, researched and voiced by AI.", shows: ["Rarely Make History"] },
  { slug: "parenting", label: "Parenting", description: "Parenting podcasts from NEON: 4 Season Parenting plans family field trips across the DC area for every season, made for parents of kids four to eight.", shows: ["4 Season Parenting", "4 Seasons Parenting"] },
];

export function findGenre(slug: string) {
  return GENRES.find((genre) => genre.slug === slug);
}

export function genreIncludesShow(genre: Genre, show: { id: string; title: string; genres?: string[] | null }): boolean {
  return Boolean(show.genres?.includes(genre.slug))
    || Boolean(genre.showIds?.includes(show.id))
    || genre.shows.some((title) => normaliseTitle(title) === normaliseTitle(show.title));
}

/** Every genre a show belongs to, in the order of the genre bar: the owner's tags, plus the desks' built-in lists. */
export function genresForShow(show: { id: string; title: string; genres?: string[] | string | null }): Genre[] {
  let tags: string[] | null = null;
  if (Array.isArray(show.genres)) tags = show.genres;
  else if (typeof show.genres === "string") {
    try {
      const parsed: unknown = JSON.parse(show.genres);
      if (Array.isArray(parsed)) tags = parsed.filter((g): g is string => typeof g === "string");
    } catch {
      tags = null;
    }
  }
  return GENRES.filter((genre) => genreIncludesShow(genre, { id: show.id, title: show.title, genres: tags }));
}
