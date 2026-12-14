import { ownerId } from "@/lib/token-owner";
import { auth } from "@/auth";
import { viewingAsOwner } from "@/lib/view-as-server";
import { status, writeLiveSettings } from "@/lib/live-providers";

async function admin() {
  return Boolean(await ownerId()) && (await viewingAsOwner(await auth()));
}
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  if (!(await admin())) return new Response(null, { status: 403 });
  try {
    return Response.json(await status(), { headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}
export async function PUT(req: Request) {
  if (!(await admin())) return new Response(null, { status: 403 });
  const url = new URL(req.url);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    return new Response(null, { status: 403 });
  if (req.headers.get("content-type") !== "application/json") return new Response(null, { status: 415 });
  if (req.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 });
  const body = await req.text();
  if (body.length > 16000) return new Response(null, { status: 413 });
  try {
    const code = await writeLiveSettings(JSON.parse(body));
    if (code !== 200) return new Response(null, { status: code });
    return Response.json(await status(), { headers });
  } catch {
    return new Response(null, { status: 503 });
  }
}
