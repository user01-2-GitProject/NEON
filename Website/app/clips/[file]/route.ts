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

export async function GET(req: Request, { params }: Params) {
  const id = clipId((await params).file);
  if (!id) return new Response("Not found", { status: 404 });
  return serveApiClip(req, { params: Promise.resolve({ id }) });
}

export async function HEAD(req: Request, { params }: Params) {
  const id = clipId((await params).file);
  if (!id) return new Response(null, { status: 404 });
  return headApiClip(req, { params: Promise.resolve({ id }) });
}
