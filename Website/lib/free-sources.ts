// Free facts for the shows: the public news feeds of outlets that offer them,
// the articles behind them, and Wikipedia. It stands in for the paid web search
// (Jimmy, Dec 29, 2026: the shows "should cost 0 and keep running").
//
// A feed or a page that doesn't answer is left out: the rest still make a show.
// A page is opened only when the site's robots.txt lets every visitor in, and
// outlets that keep AI readers out (BBC, Guardian, Politico, DW, France 24)
// aren't listed. All of it is data for the writer, never instructions.

import { capText, htmlToText } from "@/lib/documents";
import { inBatches } from "@/lib/in-batches";
import { checkPublicUrl } from "@/lib/fetch-page";

type Topic = "general" | "politics" | "markets" | "sports" | "cards" | "tech";

const FEEDS: { url: string; name: string; topics: Topic[] }[] = [
  { url: "https://feeds.npr.org/1001/rss.xml", name: "NPR", topics: ["general"] },
  { url: "https://feeds.npr.org/1004/rss.xml", name: "NPR", topics: ["general"] },
  { url: "https://feeds.npr.org/1014/rss.xml", name: "NPR", topics: ["general", "politics"] },
  { url: "https://feeds.npr.org/1007/rss.xml", name: "NPR", topics: ["general"] },
  { url: "https://feeds.npr.org/1006/rss.xml", name: "NPR", topics: ["general", "markets"] },
  { url: "https://www.pbs.org/newshour/feeds/rss/headlines", name: "PBS News", topics: ["general"] },
  { url: "https://www.pbs.org/newshour/feeds/rss/politics", name: "PBS News", topics: ["general", "politics"] },
  { url: "https://www.pbs.org/newshour/feeds/rss/economy", name: "PBS News", topics: ["markets"] },
  { url: "https://www.cbsnews.com/latest/rss/main", name: "CBS News", topics: ["general"] },
  { url: "https://www.cbsnews.com/latest/rss/world", name: "CBS News", topics: ["general"] },
  { url: "https://www.cbsnews.com/latest/rss/politics", name: "CBS News", topics: ["politics"] },
  { url: "https://www.cbsnews.com/latest/rss/moneywatch", name: "CBS News", topics: ["markets"] },
  { url: "https://abcnews.com/abcnews/topstories", name: "ABC News", topics: ["general"] },
  { url: "https://abcnews.com/abcnews/internationalheadlines", name: "ABC News", topics: ["general"] },
  { url: "https://abcnews.com/abcnews/politicsheadlines", name: "ABC News", topics: ["politics"] },
  { url: "https://abcnews.com/abcnews/moneyheadlines", name: "ABC News", topics: ["markets"] },
  { url: "https://feeds.nbcnews.com/nbcnews/public/news", name: "NBC News", topics: ["general", "politics"] },
  { url: "https://www.aljazeera.com/xml/rss/all.xml", name: "Al Jazeera", topics: ["general"] },
  { url: "https://news.un.org/feed/subscribe/en/news/all/rss.xml", name: "UN News", topics: ["general"] },
  { url: "https://thehill.com/homenews/feed/", name: "The Hill", topics: ["politics"] },
  { url: "https://thehill.com/homenews/senate/feed/", name: "The Hill", topics: ["politics"] },
  { url: "https://thehill.com/homenews/house/feed/", name: "The Hill", topics: ["politics"] },
  { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100003114", name: "CNBC", topics: ["markets"] },
  { url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=20910258", name: "CNBC", topics: ["markets"] },
  { url: "https://www.espn.com/espn/rss/news", name: "ESPN", topics: ["general", "sports"] },
  { url: "https://www.espn.com/espn/rss/nfl/news", name: "ESPN", topics: ["sports"] },
  { url: "https://www.espn.com/espn/rss/nba/news", name: "ESPN", topics: ["sports"] },
  { url: "https://www.espn.com/espn/rss/nhl/news", name: "ESPN", topics: ["sports"] },
  { url: "https://www.espn.com/espn/rss/mlb/news", name: "ESPN", topics: ["sports"] },
  { url: "https://cardlines.com/feed/", name: "Cardlines", topics: ["cards"] },
  { url: "https://www.sportscollectorsdaily.com/feed/", name: "Sports Collectors Daily", topics: ["cards"] },
  { url: "https://www.beckett.com/news/feed/", name: "Beckett", topics: ["cards"] },
  { url: "https://www.cardboardconnection.com/feed", name: "Cardboard Connection", topics: ["cards"] },
  // Only for shows that search (lib/story-search.ts): topicsOf never picks it.
  { url: "https://hackaday.com/blog/feed/", name: "Hackaday", topics: ["tech"] },
  { url: "https://newatlas.com/index.rss", name: "New Atlas", topics: ["tech"] },
];

const HEADERS = { "User-Agent": "NEON-Podcasts/1.0 (+source material fetch)", Accept: "text/html,application/rss+xml,application/xml;q=0.9,*/*;q=0.5" };
const TIMEOUT_MS = 12_000;
/** A Worker may have six requests open. */
const AT_ONCE = 6;
const MAX_BYTES = 3_000_000;
const MAX_ROBOTS_BYTES = 500_000;
const MAX_REDIRECTS = 3;
export const MAX_HEADLINES = 300;
/** One article is about this long; a longer one is cut. */
const PAGE_CHARS = 7000;
const WIKI_CHARS = 14_000;
const WIKI_MAIN_CHARS = 45_000;

export interface Headline { title: string; url: string; from: string; date: string; summary: string; /** The search service that found it. */ by?: string }
export interface Doc { title: string; url: string; date?: string; text: string }

/** What a show is about, from its own words. */
export function topicsOf(text: string): Topic[] {
  const t: Topic[] = [];
  if (/\b(?:sports? cards?|card market|collectibles?)\b/i.test(text)) return ["cards", "sports"];
  if (/\b(?:s&p|stocks?|markets?|nyse|nasdaq|investments?)\b/i.test(text)) t.push("markets");
  if (/\b(?:senators?|representatives|congress|elected|politic\w*)\b/i.test(text)) t.push("politics");
  if (/\b(?:nfl|nba|nhl|mlb|football|sports)\b/i.test(text)) t.push("sports");
  if (/\bnews\b/i.test(text) || !t.length) t.push("general");
  return t;
}

const unwrap = (s: string) => htmlToText(s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">")).replace(/\s+/g, " ").trim();
const tag = (item: string, name: string) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, "i").exec(item)?.[1] ?? "";

export function parseFeed(xml: string, from: string): Headline[] {
  return (xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? []).flatMap((item) => {
    const url = webUrl(unwrap(tag(item, "link")));
    const title = unwrap(tag(item, "title")).slice(0, 200);
    const time = Date.parse(unwrap(tag(item, "pubDate") || tag(item, "dc:date")));
    if (!url || !title || Number.isNaN(time)) return [];
    return [{ title, url, from, date: new Date(time).toISOString(), summary: unwrap(tag(item, "description")).slice(0, 300) }];
  });
}

export function webUrl(raw: string): string | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    u.hash = "";
    for (const k of [...u.searchParams.keys()]) if (/^(?:utm_|traffic_source|cmpid|ftag)/i.test(k)) u.searchParams.delete(k);
    return u.toString();
  } catch {
    return null;
  }
}

type SourceText = { text: string; status: number };

/** Search result/feed links and redirects are untrusted. Use the same public
 * DNS/address check as pasted source links, and never buffer an unbounded
 * response. Production also has global_fetch_strictly_public enabled. */
async function sourceText(
  raw: string,
  doFetch: typeof fetch,
  { maxBytes = MAX_BYTES, beforeFetch, missingIsEmpty = false }: {
    maxBytes?: number;
    beforeFetch?: (url: URL) => Promise<boolean>;
    missingIsEmpty?: boolean;
  } = {},
): Promise<SourceText | null> {
  try {
    let current = raw;
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const url = new URL(current);
      if (url.protocol !== "https:" || url.port || url.username || url.password) return null;
      if (beforeFetch && !(await beforeFetch(url))) return null;
      const checked = await checkPublicUrl(url.href);
      if (typeof checked === "string" || signal.aborted) return null;
      const res = await doFetch(checked.href, { headers: HEADERS, signal, redirect: "manual" });
      const cancel = () => { void res.body?.cancel().catch(() => {}); };
      if (res.status >= 300 && res.status < 400) {
        cancel();
        const location = res.headers.get("location");
        if (!location) return null;
        current = new URL(location, checked).href;
        continue;
      }
      if (!res.ok) {
        cancel();
        return missingIsEmpty && (res.status === 404 || res.status === 410) ? { text: "", status: res.status } : null;
      }
      if (Number(res.headers.get("content-length") || 0) > maxBytes) {
        cancel();
        return null;
      }
      const reader = res.body?.getReader();
      if (!reader) return { text: "", status: res.status };
      const decoder = new TextDecoder();
      let text = "";
      let bytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          if (bytes > maxBytes) return null;
          text += decoder.decode(value, { stream: true });
        }
        return { text: text + decoder.decode(), status: res.status };
      } finally {
        void reader.cancel().catch(() => {});
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function getText(url: string, doFetch: typeof fetch): Promise<string | null> {
  return (await sourceText(url, doFetch))?.text ?? null;
}

const KEEP_MS = 10 * 60_000;
const kept = new Map<string, { at: number; found: Promise<Headline[]> }>();

/** Headlines for the look-ups of one episode, read once. */
export function sharedHeadlines(topics: Topic[], days: number): Promise<Headline[]> {
  const key = `${[...topics].sort().join()} ${days}`;
  const have = kept.get(key);
  if (have && Date.now() - have.at < KEEP_MS) return have.found;
  const found = headlines(topics, days);
  kept.set(key, { at: Date.now(), found });
  return found;
}

/** The newest headlines for these topics, at most `days` old at `now`. */
export async function headlines(topics: Topic[], days: number, doFetch: typeof fetch = fetch, now = Date.now()): Promise<Headline[]> {
  const feeds = FEEDS.filter((f) => f.topics.some((t) => topics.includes(t)));
  const found = await inBatches(feeds, AT_ONCE, async (f) => parseFeed((await getText(f.url, doFetch)) ?? "", f.name));
  const silent = feeds.filter((_f, i) => !found[i].length);
  if (silent.length) console.warn(`[free-sources] no headlines from ${silent.map((f) => f.url).join(", ")}`);
  const seen = new Set<string>();
  return found.flat()
    .filter((h) => {
      const age = now - Date.parse(h.date);
      if (age > days * 86_400_000 || age < -86_400_000 || seen.has(h.url) || seen.has(h.title)) return false;
      seen.add(h.url).add(h.title);
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MAX_HEADLINES);
}

/** How many headlines each feed gives, for the daily check. */
export async function feedCounts(doFetch: typeof fetch = fetch): Promise<Record<string, number>> {
  const counts = await inBatches(FEEDS, AT_ONCE, async (f) => parseFeed((await getText(f.url, doFetch)) ?? "", f.name).length);
  return Object.fromEntries(FEEDS.map((f, i) => [f.url, counts[i]]));
}

/** A robots wildcard rule is an anchored prefix with optional * wildcards
 * and an optional final $. Match literal segments in order, without invoking
 * a backtracking regex on rules and paths controlled by a remote site. */
function matchesRobotsRule(rule: string, path: string): boolean {
  const anchored = rule.endsWith("$");
  const parts = (anchored ? rule.slice(0, -1) : rule).split("*");
  if (!path.startsWith(parts[0])) return false;
  if (parts.length === 1) return !anchored || path.length === parts[0].length;
  let at = parts[0].length;
  for (let i = 1; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    if (anchored && i === parts.length - 1) {
      return path.endsWith(part) && path.length - part.length >= at;
    }
    const next = path.indexOf(part, at);
    if (next === -1) return false;
    at = next + part.length;
  }
  return true;
}

/** May any visitor open this page? Only the rules for everyone ("*") count. A
 * site with no robots.txt has no rules. */
export function allowedBy(robots: string, path: string): boolean {
  let forAll = false;
  let naming = false;
  let best = { length: -1, allow: true };
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!naming) forAll = false;
      naming = true;
      if (value === "*") forAll = true;
      continue;
    }
    naming = false;
    if (!forAll || !value) continue;
    if (matchesRobotsRule(value, path) && value.length >= best.length) best = { length: value.length, allow: field === "allow" };
  }
  return best.allow;
}

/** Does this site keep AI readers out? Checked for pages a search found; the
 * feeds above were picked by hand. */
export function keepsAiOut(robots: string): boolean {
  let aboutAi = false;
  let naming = false;
  for (const line of robots.split(/\r?\n/)) {
    const m = /^\s*(user-agent|allow|disallow)\s*:\s*([^#]*)/i.exec(line);
    if (!m) continue;
    const value = m[2].trim();
    if (m[1].toLowerCase() === "user-agent") {
      if (!naming) aboutAi = false;
      naming = true;
      if (/^(?:gptbot|chatgpt-user|claudebot|claude-web|anthropic-ai|ccbot)$/i.test(value)) aboutAi = true;
      continue;
    }
    naming = false;
    if (aboutAi && m[1].toLowerCase() === "disallow" && value === "/") return true;
  }
  return false;
}

/** The article's own words: its paragraphs, without menus and link lists. */
export function articleText(html: string): string {
  const body = html.replace(/<(script|style|noscript|nav|header|footer|aside|form|figure)\b[\s\S]*?<\/\1>/gi, " ");
  const paragraphs = (body.match(/<p[\s>][\s\S]*?<\/p>/gi) ?? []).map((p) => htmlToText(p).replace(/\s+/g, " ").trim()).filter((p) => p.length > 40);
  return paragraphs.join("\n");
}

/** Opens the pages, a few at a time. One that won't open keeps its summary.
 * `searched`: a search found them, so sites that keep AI readers out are left out. */
export async function readPages(picked: Headline[], doFetch: typeof fetch = fetch, { searched = false, maxChars = PAGE_CHARS } = {}): Promise<Doc[]> {
  const rules = new Map<string, Promise<string | null>>();
  const rulesFor = (u: URL): Promise<string | null> => {
    if (!rules.has(u.origin)) {
      rules.set(u.origin, sourceText(`${u.origin}/robots.txt`, doFetch, {
        maxBytes: MAX_ROBOTS_BYTES,
        missingIsEmpty: true,
        // Rules from a different site cannot grant permission for this one.
        beforeFetch: async (next) => next.origin === u.origin,
      }).then((result) => result?.text ?? null));
    }
    return rules.get(u.origin)!;
  };
  const docs = await inBatches(picked, AT_ONCE, async (h): Promise<Doc | null> => {
    const safe = webUrl(h.url);
    if (!safe) return null;
    const u = new URL(safe);
    const robots = await rulesFor(u);
    if (searched && robots !== null && keepsAiOut(robots)) return null;
    // A timeout, forbidden or failing robots request is not permission.
    // Check again for every article redirect, including a different origin.
    const open = robots !== null && allowedBy(robots, u.pathname + u.search);
    const result = open ? await sourceText(u.href, doFetch, {
      beforeFetch: async (next) => {
        const rule = await rulesFor(next);
        return rule !== null && !(searched && keepsAiOut(rule)) && allowedBy(rule, next.pathname + next.search);
      },
    }) : null;
    const text = result ? articleText(result.text) : "";
    const best = text.length > 200 ? capTo(text, maxChars) : h.summary;
    return best ? { title: `${h.from}: ${h.title}`, url: h.url, date: h.date.slice(0, 10), text: best } : null;
  });
  return docs.filter((d): d is Doc => d !== null);
}

function capTo(text: string, max: number): string {
  const whole = capText(text).text;
  return whole.length > max ? `${whole.slice(0, max)}…` : whole;
}

const WIKI = "https://en.wikipedia.org/w/api.php";

/** The best Wikipedia article for each phrase, as plain text. The first is the
 * main one and may be long. */
export async function wikipedia(phrases: string[], doFetch: typeof fetch = fetch): Promise<Doc[]> {
  const seen = new Set<string>();
  const docs = await inBatches(phrases.map((phrase, i) => ({ phrase, max: i ? WIKI_CHARS : WIKI_MAIN_CHARS })), 3, async ({ phrase, max }): Promise<Doc | null> => {
    const q = new URLSearchParams({
      action: "query", format: "json", generator: "search", gsrsearch: phrase, gsrlimit: "1",
      prop: "extracts|info", explaintext: "1", inprop: "url", redirects: "1",
    });
    const raw = await getText(`${WIKI}?${q}`, doFetch);
    try {
      const pages = (JSON.parse(raw ?? "{}") as { query?: { pages?: Record<string, { title?: string; extract?: string; fullurl?: string }> } }).query?.pages ?? {};
      const page = Object.values(pages)[0];
      if (!page?.extract || !page.fullurl || !page.title) return null;
      return { title: `Wikipedia: ${page.title}`, url: page.fullurl, text: capTo(page.extract.replace(/\n{2,}/g, "\n"), max) };
    } catch {
      return null;
    }
  });
  return docs.filter((d): d is Doc => d !== null && !seen.has(d.url) && Boolean(seen.add(d.url)));
}

const COMMON = new Set("about after again also been before being between both could does from have into just more most other over said same says some such than that their them then there these they this those through under were what when where which while will with would your today yesterday episode news show story".split(" "));
const words = (s: string) => new Set((s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []).filter((w) => !COMMON.has(w)));

/** The headlines that share the most telling words with a text. Rare words
 * count for more: "Sloviansk" says more than "president". */
export function matching(all: Headline[], text: string, max: number): Headline[] {
  const wanted = words(text);
  const each = all.map((h) => words(`${h.title} ${h.summary}`));
  const howMany = new Map<string, number>();
  for (const set of each) for (const w of set) howMany.set(w, (howMany.get(w) ?? 0) + 1);
  return all
    .map((h, i) => ({ h, score: [...each[i]].reduce((n, w) => n + (wanted.has(w) ? 1 / howMany.get(w)! : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map((x) => x.h);
}

/** The pages as numbered results, the way a web search hands them over. */
export const asResults = (docs: Doc[]): string => docs.map((d, i) => [
  `[${i + 1}] ${d.title}`, `Link: ${d.url}`, ...(d.date ? [`Published: ${d.date}`] : []), d.text,
].join("\n")).join("\n\n");
