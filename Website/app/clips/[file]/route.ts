import { NextResponse } from "next/server";
import { clipIsUp, clipKey } from "@/lib/clips";
import { sql } from "@/lib/db";
import { parseRange, replayBucket } from "@/lib/live-replays";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ file: string }> };

// Public clip address for schedulers. Only a clip that is on the home page.
// The body is buffered so GET and HEAD can send an exact Content-Length.
// A streamed R2 body is sent chunked, and OpenNext/Cloudflare then drop the length.
const CLIP_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.mp4$/i;

function clipId(file: string): string | null {
  return CLIP_FILE.exec(file)?.[1] ?? null;
}

function clipHeaders(id: string, length: number, extra?: Record<string, string>): Headers {
  return new Headers({
    "Content-Type": "video/mp4",
    "Content-Length": String(length),
    "Accept-Ranges": "bytes",
    // no-transform asks Cloudflare not to compress or rewrite the file and drop the length.
    "Cache-Control": "public, max-age=300, no-transform",
    "Content-Disposition": `inline; filename="${id}.mp4"`,
    "X-Content-Type-Options": "nosniff",
    ...extra,
  });
}

async function serve(req: Request, { params }: Params) {
  const id = clipId((await params).file);
  if (!id) return new Response("Not found", { status: 404 });
  if (!(await clipIsUp(sql, id))) return NextResponse.json({ error: "We couldn't find that clip." }, { status: 404 });

  const bucket = await replayBucket();
  const key = clipKey(id);
  const meta = await bucket.head(key);
  if (!meta) return NextResponse.json({ error: "We couldn't find that clip." }, { status: 404 });

  const range = parseRange(req.headers.get("range"), meta.size);
  if (range === "bad") {
    return new Response(null, { status: 416, headers: clipHeaders(id, 0, { "Content-Range": `bytes */${meta.size}` }) });
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? meta.size - 1;
  const length = meta.size === 0 ? 0 : end - start + 1;
  const headers = clipHeaders(id, length, range ? { "Content-Range": `bytes ${start}-${end}/${meta.size}` } : undefined);
  const status = range ? 206 : 200;
  if (req.method === "HEAD") return new Response(null, { status, headers });

  const obj = await bucket.get(key, range ? { range: { offset: start, length } } : undefined);
  if (!obj) return NextResponse.json({ error: "We couldn't find that clip." }, { status: 404 });
  const bytes = new Uint8Array(await new Response(obj.body).arrayBuffer());
  headers.set("Content-Length", String(bytes.byteLength));
  return new Response(bytes, { status, headers });
}

export const GET = serve;
export const HEAD = serve;
