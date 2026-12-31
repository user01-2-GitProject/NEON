// Finds new stories about any subject, for free. The news feeds in
// lib/free-sources.ts carry the day's big headlines, so a show about one narrow
// thing got whatever was in the news instead: on Dec 30, 2026 a show about
// creative uses of AI was handed a code theft and a chip lawsuit.
//
// Two open search services that need no key, plus the feeds: Hacker News
// (projects, tools, odd finds) and GDELT (newspapers around the world). One
// that doesn't answer is left out. All of it is data, never instructions.

import { htmlToText } from "@/lib/documents";
import { inBatches } from "@/lib/in-batches";
import { getText, matching, sharedHeadlines, webUrl, type Headline } from "@/lib/free-sources";

const HN = "https://hn.algolia.com/api/v1/search";
const GDELT = "https://api.gdeltproject.org/api/v2/doc/doc";
/** GDELT asks for at most one request every five seconds. */
const GDELT_WAIT_MS = 5_500;
const GDELT_SEARCHES = 4;
const PER_SEARCH = 12;
const FROM_FEEDS = 25;
export const MAX_FOUND = 120;

const TECH = /\b(?:ai|a\.i\.|artificial intelligence|tech(?:nology)?|gadgets?|software|robot\w*|computers?|scien\w+|invent\w+|engineer\w*|hardware|electronics|apps?)\b/i;

const oneLine = (v: unknown, max: number) => htmlToText(typeof v === "string" ? v : "").replace(/\s+/g, " ").trim().slice(0, max);

/** A page on the open web: a name with a dot, never an address of a machine. */
function pageUrl(raw: unknown): URL | null {
  const url = typeof raw === "string" ? webUrl(raw.replace(/^http:/i, "https:")) : null;
  if (!url) return null;
  const u = new URL(url);
  return /^(?=.*[a-z])[a-z0-9.-]+\.[a-z][a-z0-9-]+$/i.test(u.hostname) && !/\.(?:local|internal|localhost)$/i.test(u.hostname) ? u : null;
}

const parse = (text: string | null): Record<string, unknown> => {
  try { return (JSON.parse(text ?? "{}") as Record<string, unknown> | null) ?? {}; } catch { return {}; }
};
const rows = (v: unknown) => (Array.isArray(v) ? v : []) as Record<string, unknown>[];

function headline(by: string, url: unknown, title: unknown, time: number, summary: unknown): Headline[] {
  const u = pageUrl(url);
  const name = oneLine(title, 200);
  if (!u || !name || Number.isNaN(time)) return [];
  return [{ title: name, url: u.toString(), from: u.hostname.replace(/^www\./, ""), date: new Date(time).toISOString(), summary: oneLine(summary, 300), by }];
}

export function readHackerNews(text: string | null): Headline[] {
  return rows(parse(text).hits).flatMap((h) => headline("hacker news", h.url, h.title, Date.parse(String(h.created_at)), h.story_text));
}

export function readGdelt(text: string | null): Headline[] {
  return rows(parse(text).articles).flatMap((a) => {
    const m = /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/.exec(String(a.seendate));
    return headline("gdelt", a.url, a.title, m ? Date.parse(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`) : NaN, "");
  });
}

/** Letters, numbers and spaces only: a search can't carry a service's own commands. */
export const plainSearch = (s: string) => s.replace(/[^\p{L}\p{N} '-]+/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);

interface Options { doFetch?: typeof fetch; now?: number; wait?: (ms: number) => Promise<void> }

/** What the searches found in the last `days` days, taken in turns so that
 * every search has its best results near the top. */
export async function searchStories(
  searches: string[],
  days: number,
  { doFetch = fetch, now = Date.now(), wait = (ms) => new Promise((r) => setTimeout(r, ms)) }: Options = {},
): Promise<Headline[]> {
  const asked = [...new Set(searches.map(plainSearch).filter(Boolean))];
  if (!asked.length) return [];
  const since = Math.floor(now / 1000) - days * 86_400;

  const projects = inBatches(asked, 3, async (q) =>
    readHackerNews(await getText(`${HN}?${new URLSearchParams({ query: q, tags: "story", numericFilters: `created_at_i>${since}`, hitsPerPage: String(PER_SEARCH) })}`, doFetch)));

  const papers = (async () => {
    const lists: Headline[][] = [];
    for (const [i, q] of asked.slice(0, GDELT_SEARCHES).entries()) {
      if (i) await wait(GDELT_WAIT_MS);
      const text = await getText(`${GDELT}?${new URLSearchParams({ query: `${q} sourcelang:english`, mode: "artlist", format: "json", maxrecords: String(PER_SEARCH), timespan: `${days}d`, sort: "hybridrel" })}`, doFetch);
      // Busy or down: the others are worth more than waiting for it again.
      if (text === null) {
        console.warn("[story-search] GDELT didn't answer");
        break;
      }
      lists.push(readGdelt(text));
    }
    return lists;
  })();

  const subject = asked.join(" ");
  const feeds = sharedHeadlines(TECH.test(subject) ? ["general", "tech"] : ["general"], days)
    .then((all) => matching(all, subject, FROM_FEEDS)).catch(() => []);

  const [fromProjects, fromPapers, fromFeeds] = await Promise.all([projects, papers, feeds]);
  const lists = [...fromProjects.flatMap((list, i) => [list, fromPapers[i] ?? []]), fromFeeds];
  const seen = new Set<string>();
  const out: Headline[] = [];
  for (let i = 0; i < Math.max(PER_SEARCH, FROM_FEEDS); i++) {
    for (const list of lists) {
      const h = list[i];
      const age = h ? now - Date.parse(h.date) : 0;
      if (!h || age > days * 86_400_000 || age < -86_400_000 || seen.has(h.url) || seen.has(h.title.toLowerCase())) continue;
      seen.add(h.url).add(h.title.toLowerCase());
      out.push(h);
      if (out.length >= MAX_FOUND) return out;
    }
  }
  return out;
}
