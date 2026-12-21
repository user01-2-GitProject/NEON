import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { newApiToken, tokenHash } from "@/lib/api-tokens";
import { ownerId } from "@/lib/token-owner";
import { roleForEmail } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET() {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const tokens = await sql`
    select id, label, scope, created_by, created_at, last_used_at, revoked_at
    from api_tokens order by created_at desc
  `;
  return NextResponse.json({ tokens }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const createdBy = await ownerId();
  if (!createdBy) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const body = await req.json().catch(() => null);
  const label = typeof body?.label === "string" ? body.label.trim() : "";
  const scope = body?.scope;
  if (!label || label.length > 100 || (scope !== "read_only" && scope !== "read_write")) {
    return NextResponse.json({ error: "Give the key a name and pick read-only or read-write." }, { status: 400 });
  }
  // An owner may mint a key for a staff account (STAFF_EMAILS, e.g. Rockefeller)
  // to paste into that agent's own settings. The key carries staff powers only.
  let holder = createdBy;
  if (body?.staff_email !== undefined) {
    const email = typeof body.staff_email === "string" ? body.staff_email.trim().toLowerCase() : "";
    if (!email || roleForEmail(email) !== "staff") {
      return NextResponse.json({ error: "That address isn't on the staff list." }, { status: 400 });
    }
    const users = (await sql`
      insert into users (email, role) values (${email}, 'member')
      on conflict (email) do update set email = excluded.email
      returning id
    `) as { id: string }[];
    holder = users[0].id;
  }
  const token = newApiToken();
  const rows = (await sql`
    insert into api_tokens (token_hash, label, scope, created_by)
    values (${await tokenHash(token)}, ${label}, ${scope}, ${holder})
    returning id, label, scope, created_by, created_at, last_used_at, revoked_at
  `) as Record<string, unknown>[];
  return NextResponse.json({ ...rows[0], token }, {
    status: 201,
    headers: { "Cache-Control": "no-store" },
  });
}
