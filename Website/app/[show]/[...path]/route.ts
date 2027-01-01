import { readFeedText, serveFeedFile } from "@/lib/feed-store";
import { capLegacyFeed, isLegacyShow, legacyUpstreamUrl, looksLikeFeed, rewriteLegacyFeed } from "@/lib/legacy-feeds";
import { addWebsiteEpisodes, websiteAudio, websiteEpisodes, websiteFedShowId } from "@/lib/website-feed";
import { showForFeedSlug } from "@/lib/show-slug";
import { sql } from "@/lib/db";
import { GET as getEpisodeAudio, HEAD as headEpisodeAudio } from "@/app/api/episodes/[id]/audio/route";
import { GET as getTokenFeed } from "@/app/feed/[token]/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ show: string; path: string[] }> };

const PASS_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"];
const notFound = () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

// The feed as podcast apps see it: our own addresses, the episodes the app made,
// then the latest-5 cap. If the database can't be read this throws, and the
// caller answers 502: podcast apps keep the copy they have and try again, where
// a feed that briefly lost an episode would make them drop it.
async function publicFeed(body: string, show: string): Promise<string> {
  const feed = rewriteLegacyFeed(body);
  if (!websiteFedShowId(show)) return capLegacyFeed(feed, show);
  return capLegacyFeed(addWebsiteEpisodes(feed, show, await websiteEpisodes(sql, show)), show);
}

async function handle(req: Request, { params }: Params) {
  const { show, path } = await params;
  // Shows that are not one of the old hand-made feeds still get a public
  // /<slug>/feed.xml, built from the same episodes as /feed/<token>.
  if (!isLegacyShow(show)) {
    if (path.length !== 1 || path[0] !== "feed.xml") return notFound();
    const found = await showForFeedSlug(sql, show);
    if (!found) return notFound();
    const feed = await getTokenFeed(req, { params: Promise.resolve({ token: found.rss_token }) });
    if (feed.status !== 200 || req.method === "HEAD") return feed;
    const body = (await feed.text())
      .split(`/feed/${found.rss_token}`).join(`/${found.slug}/feed.xml`);
    return new Response(body, { status: 200, headers: feed.headers });
  }
  const target = legacyUpstreamUrl(show, path);
  if (!target) return notFound();
  const isFeed = path.length === 1 && path[0] === "feed.xml";

  try {
    return await serve(req, show, path, target, isFeed);
  } catch (err) {
    console.error("[feeds] could not serve", show, err);
    return new Response("Upstream unavailable", { status: 502 });
  }
}

async function serve(req: Request, show: string, path: string[], target: string, isFeed: boolean): Promise<Response> {
  // Copied into R2 already? Serve it from there.
  if (isFeed) {
    const stored = await readFeedText(show);
    if (stored && looksLikeFeed("application/xml", stored)) {
      return new Response(req.method === "HEAD" ? null : await publicFeed(stored, show), {
        status: 200,
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=60, stale-while-revalidate=600" },
      });
    }
  } else {
    const stored = await serveFeedFile(req, show, path);
    if (stored) return stored;
    // Audio of an episode the app made: hand over to the website's own audio
    // route, which handles HEAD, Range and counting plays.
    const made = await websiteAudio(sql, show, path);
    if (made) {
      const url = new URL(`/api/episodes/${made.id}/audio?feed=${encodeURIComponent(made.token)}`, req.url);
      const serveAudio = req.method === "HEAD" ? headEpisodeAudio : getEpisodeAudio;
      return serveAudio(new Request(url, { method: req.method, headers: req.headers }), { params: Promise.resolve({ id: made.id }) });
    }
  }

  const forward = new Headers();
  const range = req.headers.get("range");
  if (range && !isFeed) forward.set("range", range);
  let upstream: Response;
  try {
    upstream = await fetch(target, { method: isFeed ? "GET" : req.method, headers: forward, redirect: "follow", cache: "no-store" });
  } catch {
    return new Response("Upstream unavailable", { status: 502 });
  }
  if (upstream.status === 404) return notFound();
  if (!upstream.ok) return new Response("Upstream unavailable", { status: 502 });

  if (isFeed) {
    const body = await upstream.text();
    // The upstream serves an HTML fallback page for shows with no feed.
    if (!looksLikeFeed(upstream.headers.get("content-type"), body)) return notFound();
    const out = await publicFeed(body, show);
    return new Response(req.method === "HEAD" ? null : out, {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=60, stale-while-revalidate=600",
      },
    });
  }

  // Media: refuse HTML fallback pages, stream everything else (with Range support).
  if (/text\/html/i.test(upstream.headers.get("content-type") ?? "")) return notFound();
  const headers = new Headers({ "cache-control": "public, max-age=86400" });
  for (const name of PASS_HEADERS) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(req.method === "HEAD" ? null : upstream.body, { status: upstream.status, headers });
}

export const GET = handle;
export const HEAD = handle;
