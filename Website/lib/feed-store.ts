// Network show feeds, audio and art copied out of the old "neon-feeds" Pages
// site into R2 (AUDIO bucket, under feeds/<show>/...). The /<show>/... route
// serves from here first and falls back to the old upstream for anything not
// copied yet.
type R2Range = { offset?: number; length?: number; suffix?: number };
type R2Body = {
  body: ReadableStream;
  size: number;
  range?: R2Range;
  httpEtag: string;
  uploaded: Date;
  httpMetadata?: { contentType?: string };
  text(): Promise<string>;
};
type Bucket = { get(key: string, opts?: { range?: Headers }): Promise<R2Body | null>; head(key: string): Promise<R2Body | null> };

async function bucket(): Promise<Bucket | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    return ((env as unknown as { AUDIO?: Bucket }).AUDIO) ?? null;
  } catch {
    return null;
  }
}

export function feedKey(show: string, path: string[]): string {
  return `feeds/${show}/${path.join("/")}`;
}

export async function readFeedText(show: string): Promise<string | null> {
  const b = await bucket();
  const obj = b ? await b.get(feedKey(show, ["feed.xml"])) : null;
  return obj ? obj.text() : null;
}

/** Serve a stored media file (with Range), or null when it isn't in R2. */
export async function serveFeedFile(req: Request, show: string, path: string[]): Promise<Response | null> {
  const b = await bucket();
  if (!b) return null;
  const key = feedKey(show, path);
  const range = req.headers.get("range");
  const obj = req.method === "HEAD" ? await b.head(key) : await b.get(key, range ? { range: req.headers } : undefined);
  if (!obj) return null;
  const headers = new Headers({
    "content-type": obj.httpMetadata?.contentType || "application/octet-stream",
    "cache-control": "public, max-age=86400",
    "accept-ranges": "bytes",
    etag: obj.httpEtag,
    "last-modified": obj.uploaded.toUTCString(),
  });
  let status = 200;
  if (range && obj.range && req.method !== "HEAD") {
    const r = obj.range;
    const start = r.suffix !== undefined ? obj.size - r.suffix : r.offset ?? 0;
    const length = r.suffix !== undefined ? r.suffix : r.length ?? obj.size - start;
    headers.set("content-range", `bytes ${start}-${start + length - 1}/${obj.size}`);
    headers.set("content-length", String(length));
    status = 206;
  } else {
    headers.set("content-length", String(obj.size));
  }
  return new Response(req.method === "HEAD" ? null : obj.body, { status, headers });
}
