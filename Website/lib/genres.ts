// Curated titles from the NEON catalog. Shows do not store a genre yet.
export const GENRES = [
  { slug: "news", label: "News", shows: ["5W News USA", "5W USA News", "5W News Global", "5W Global News"] },
  { slug: "sports", label: "Sports", shows: ["District Daily Dose", "You Play to Win the Game"] },
  { slug: "comedy", label: "Comedy", shows: [] },
  { slug: "tech", label: "Tech", shows: [] },
  { slug: "entertainment", label: "Entertainment", shows: [] },
  { slug: "true-crime", label: "True Crime", shows: ["Never Hurt a Fly", "Unsuspected Killers"] },
  { slug: "global", label: "Global", shows: ["5W News Global", "5W Global News"] },
  { slug: "home-and-garden", label: "H&G", heading: "Home & Garden", shows: [] },
  { slug: "history", label: "History", shows: ["Rarely Make History"] },
  { slug: "business", label: "Business", shows: ["5:01 Diamond Hands", "The Going Rate"] },
  { slug: "culture", label: "Culture", shows: ["4 Season Parenting", "4 Seasons Parenting"] },
  { slug: "opinion", label: "Opinion", shows: [] },
];

export function findGenre(slug: string) {
  return GENRES.find((genre) => genre.slug === slug);
}
