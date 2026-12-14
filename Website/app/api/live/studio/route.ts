import { ownerId } from "@/lib/token-owner";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { viewingAsOwner } from "@/lib/view-as-server";
import { valid, maxBytes } from "@/lib/live-studio";

export async function GET() {
  if (!(await ownerId()) || !(await viewingAsOwner(await auth()))) return new Response(null, { status: 403 });
  const [row] = await sql`SELECT revision, document FROM live_studio WHERE id = 1`;
  return Response.json(
    { revision: row.revision, studio: JSON.parse(row.document) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function PUT(request: Request) {
  if (!(await ownerId()) || !(await viewingAsOwner(await auth()))) return new Response(null, { status: 403 });
  if (request.headers.get("content-type") !== "application/json") return new Response(null, { status: 415 });
  const body = await request.arrayBuffer();
  if (body.byteLength > maxBytes) return new Response(null, { status: 413 });
  let data;
  try {
    data = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!Number.isSafeInteger(data?.revision) || !valid(data.studio))
    return new Response(null, { status: 400 });
  const [row] =
    await sql`UPDATE live_studio SET document = ${JSON.stringify(data.studio)}, revision = revision + 1
    WHERE id = 1 AND revision = ${data.revision} RETURNING revision`;
  return row ? Response.json({ revision: row.revision }) : new Response(null, { status: 409 });
}
