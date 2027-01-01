import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { checkAvatar } from "@/lib/profile";

export const runtime = "nodejs";

const MISSING_TABLE = "Profile pictures aren't available yet (database migration needed).";

export async function GET(req: Request) {
  const caller = await currentCaller({
    session: await auth(),
    authHeader: req.headers.get("authorization"),
    db: sql,
  });
  if (!caller) return new Response("Unauthorized", { status: 401 });

  try {
    const rows = (await sql`
      select content_type, data
      from user_avatars where user_id = ${caller.userId}
      limit 1
    `) as { content_type: string; data: Buffer }[];
    const row = rows[0];
    if (!row) return new Response("Not found", { status: 404 });
    const bytes = Buffer.from(row.data);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": row.content_type,
        "Cache-Control": "private, max-age=0, must-revalidate",
        "Content-Length": String(bytes.byteLength),
      },
    });
  } catch (err) {
    const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "";
    if (code === "42P01" || code === "42703") return new Response(MISSING_TABLE, { status: 503 });
    throw err;
  }
}

export async function POST(req: Request) {
  const caller = await currentCaller({
    session: await auth(),
    authHeader: req.headers.get("authorization"),
    db: sql,
  });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "Pick a picture to upload." }, { status: 400 });
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const checked = checkAvatar(bytes);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });

  try {
    await sql`
      insert into user_avatars (user_id, content_type, data, updated_at)
      values (${caller.userId}, ${checked.contentType}, ${bytes}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      on conflict (user_id) do update
        set content_type = excluded.content_type,
            data = excluded.data,
            updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    `;
    await sql`update users set avatar_updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now'), avatar_removed = 0 where id = ${caller.userId}`;
  } catch (err) {
    const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "";
    if (code === "42P01" || code === "42703") return NextResponse.json({ error: MISSING_TABLE }, { status: 503 });
    throw err;
  }

  return NextResponse.json({ ok: true, avatar_url: `/api/me/avatar?u=${Date.now().toString(36)}` });
}

export async function DELETE(req: Request) {
  const caller = await currentCaller({
    session: await auth(),
    authHeader: req.headers.get("authorization"),
    db: sql,
  });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  try {
    await sql`delete from user_avatars where user_id = ${caller.userId}`;
    await sql`update users set avatar_updated_at = null, avatar_removed = 1 where id = ${caller.userId}`;
  } catch (err) {
    const code = typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "";
    if (code === "42P01" || code === "42703") return NextResponse.json({ error: MISSING_TABLE }, { status: 503 });
    throw err;
  }
  return NextResponse.json({ ok: true });
}
