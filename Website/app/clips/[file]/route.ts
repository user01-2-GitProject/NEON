import { GET as serveApiClip, HEAD as headApiClip } from "@/app/api/clips/[id]/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ file: string }> };

// Public clip address for schedulers that reject /api/clips/<id>. Same video,
// and the API route still serves only a clip that is on the home page.
const CLIP_FILE = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.mp4$/i;

function clipId(file: string): string | null {
  return CLIP_FILE.exec(file)?.[1] ?? null;
}

function asPublicClip(res: Response, id: string, method: string): Response {
  if (res.status !== 200 && res.status !== 206 && res.status !== 416) return res;
  const headers = new Headers(res.headers);
  headers.set("Content-Type", "video/mp4");
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=300");
  headers.set("Content-Disposition", `inline; filename="${id}.mp4"`);
  headers.delete("Set-Cookie");
  return new Response(method === "HEAD" ? null : res.body, { status: res.status, headers });
}

export async function GET(req: Request, { params }: Params) {
  const id = clipId((await params).file);
  if (!id) return new Response("Not found", { status: 404 });
  return asPublicClip(await serveApiClip(req, { params: Promise.resolve({ id }) }), id, "GET");
}

export async function HEAD(req: Request, { params }: Params) {
  const id = clipId((await params).file);
  if (!id) return new Response(null, { status: 404 });
  return asPublicClip(await headApiClip(req, { params: Promise.resolve({ id }) }), id, "HEAD");
}
