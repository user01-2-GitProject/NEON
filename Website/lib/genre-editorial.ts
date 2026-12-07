// Listener-facing desk copy. The show catalog in genres.ts owns membership.
export const GENRE_EDITORIAL = {
  news: {
    marker: "The briefing",
    headline: "Know what happened. Know why it matters.",
    description: "U.S. and world headlines, plus the latest from across the NEON network.",
  },
  sports: {
    marker: "The press box",
    headline: "From the District to the final whistle.",
    description: "Washington teams, game-day coverage, and the stories behind the score.",
  },
  comedy: {
    marker: "The funny pages",
    headline: "A little less serious, please.",
    description: "Sharp riffs, strange premises, and a good laugh at the way things are.",
  },
  tech: {
    marker: "The signal",
    headline: "What’s next, without the hype.",
    description: "AI, gadgets, and the people building the tools we’ll use tomorrow.",
  },
  entertainment: {
    marker: "The marquee",
    headline: "What’s worth your watch, listen, or ticket.",
    description: "Film, television, music, and a look behind the scenes.",
  },
  "true-crime": {
    marker: "The case files",
    headline: "The evidence. The questions. The people.",
    description: "Cases told with care, with room for what we know and what we don’t.",
  },
  global: {
    marker: "The world edition",
    headline: "The story doesn’t stop at the border.",
    description: "International headlines and the context that makes them matter closer to home.",
  },
  "home-and-garden": {
    marker: "The good ground",
    headline: "Make a little more of where you live.",
    description: "Practical ideas for growing things, fixing things, and making a place your own.",
  },
  history: {
    marker: "The archive",
    headline: "The past is rarely what you remember.",
    description: "Overlooked people, turning points, and the everyday details that make history stick.",
  },
  money: {
    marker: "The market desk",
    headline: "Follow the money. Read the fine print.",
    description: "Markets, personal finance, and the stories behind the numbers.",
  },
  parenting: {
    marker: "The family desk",
    headline: "For the busy, messy business of raising people.",
    description: "Real questions about family life, from the small wins to the big transitions.",
  },
  opinion: {
    marker: "The editorial page",
    headline: "A point of view, not the final word.",
    description: "Arguments, perspectives, and ideas worth sitting with before you take a side.",
  },
} as const;

export type GenreSlug = keyof typeof GENRE_EDITORIAL;
