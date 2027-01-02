import { getCloudflareContext } from "@opennextjs/cloudflare";
import { parseRange } from "@/lib/live-replays";
import { stationIsTest } from "@/lib/station";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Assets = { fetch(url: string): Promise<Response> };

/** TEST ONLY: the test copy's reels. Joining mid-song means asking for the middle
 * of a file, which the website's plain files can't answer. The real station plays
 * from the audio store instead. */
export async function GET(req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const missing = () => new Response("Not found", { status: 404 });
  if (!stationIsTest() || !/^[a-z0-9-]+\.mp3$/.test(file)) return missing();
  const { env } = await getCloudflareContext({ async: true });
  const found = await (env as unknown as { ASSETS: Assets }).ASSETS.fetch(`https://assets.local/embed-files/station-test/${file}`);
  if (!found.ok) return missing();
  const bytes = await found.arrayBuffer();
  const headers: Record<string, string> = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=3600", "Access-Control-Allow-Origin": "*" };
  const range = parseRange(req.headers.get("range"), bytes.byteLength);
  if (range === "bad") return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${bytes.byteLength}` } });
  if (!range) return new Response(bytes, { headers: { ...headers, "Content-Length": String(bytes.byteLength) } });
  return new Response(bytes.slice(range.start, range.end + 1), {
    status: 206,
    headers: { ...headers, "Content-Length": String(range.end - range.start + 1), "Content-Range": `bytes ${range.start}-${range.end}/${bytes.byteLength}` },
  });
}
