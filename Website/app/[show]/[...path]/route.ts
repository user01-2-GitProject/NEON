import { readFeedText, serveFeedFile } from "@/lib/feed-store";
import { capLegacyFeed, isLegacyShow, legacyUpstreamUrl, looksLikeFeed, rewriteLegacyFeed } from "@/lib/legacy-feeds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ show: string; path: string[] }> };

const PASS_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"];
const notFound = () => new Response("Not found", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });

async function handle(req: Request, { params }: Params) {
  const { show, path } = await params;
  if (!isLegacyShow(show)) return notFound();
  const target = legacyUpstreamUrl(show, path);
  if (!target) return notFound();
  const isFeed = path.length === 1 && path[0] === "feed.xml";

  // Copied into R2 already? Serve it from there.
  if (isFeed) {
    const stored = await readFeedText(show);
    if (stored && looksLikeFeed("application/xml", stored)) {
      return new Response(req.method === "HEAD" ? null : capLegacyFeed(rewriteLegacyFeed(stored), show), {
        status: 200,
        headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=60, stale-while-revalidate=600" },
      });
    }
  } else {
    const stored = await serveFeedFile(req, show, path);
    if (stored) return stored;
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
    const out = capLegacyFeed(rewriteLegacyFeed(body), show);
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
