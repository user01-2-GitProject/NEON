// What kind of show this is, read from its setup (style_guide) and genres.
// Pure: no server imports, so the wizard can use it in the browser too.
import { GENRES, genreIncludesShow } from "@/lib/genres";

// One "## Heading" section of a show's setup, or "" when it isn't there.
export function setupSection(styleGuide: string, heading: string): string {
  const re = new RegExp(`^##\\s+${heading}\\s*$`, "im");
  const m = re.exec(styleGuide);
  if (!m) return "";
  const rest = styleGuide.slice(m.index + m[0].length);
  const next = rest.search(/^##\s/m);
  return (next === -1 ? rest : rest.slice(0, next)).trim();
}

// One wizard answer line ("- What time period? This week"), or "".
export function setupAnswer(styleGuide: string, question: string): string {
  const escaped = question.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`^\\s*-\\s*${escaped}\\s*(.*)$`, "im").exec(styleGuide);
  return (m?.[1] || "").trim();
}

// A show about what's happening now (news, markets, "today", "this week"),
// as opposed to history, fiction or timeless topics. Its episodes need facts
// from now, so it is always looked up before writing and never written from
// the model's memory.
export function isCurrentShow(styleGuide: string | null | undefined): boolean {
  const text = styleGuide || "";
  // Older setups say "- Time: today" under Setting instead of the wizard question.
  const period = setupAnswer(text, "What time period?") || setupAnswer(text, "Time:");
  if (/history|timeless/i.test(period)) return false;
  if (/daily|today|this week|this month/i.test(period)) return true;
  const format = setupSection(text, "Format").split("\n")[0].trim();
  return /^(news|markets)\b/i.test(format);
}

/** News and sports shows are about real, recent events, so their episodes
 * can't be written or passed without sources. Sports history can. */
export function needsSources(show: ShowKindInput): boolean {
  const period = setupAnswer(show.style_guide || "", "What time period?");
  return (show.genres ?? []).some((g) => g === "news" || g === "sports") && !/history|timeless/i.test(period);
}

// Genres whose episodes go stale fast (jimmy, Dec 14: "if it's not a news,
// sports, or current events based podcast it should be able to" be made ahead).
export const FRESH_GENRES = ["news", "sports", "global"];

export interface ShowKindInput {
  id?: string | null;
  title?: string | null;
  style_guide?: string | null;
  genres?: string[] | null;
}

/** News, sports and current-events shows: made close to air so they stay fresh. */
export function needsFreshEpisodes(show: ShowKindInput): boolean {
  if (isCurrentShow(show.style_guide)) return true;
  const target = { id: show.id || "", title: show.title || "", genres: Array.isArray(show.genres) ? show.genres : null };
  return FRESH_GENRES.some((slug) => {
    const genre = GENRES.find((g) => g.slug === slug);
    return Boolean(genre && genreIncludesShow(genre, target));
  });
}
