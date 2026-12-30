import { NextRequest, NextResponse } from "next/server";
import { ownerId } from "@/lib/token-owner";
import { sql } from "@/lib/db";
import { isTier } from "@/lib/membership-plans";
import type { Plan } from "@/lib/plans";

export const runtime = "nodejs";

const VALID_PLANS = new Set<Plan>(["free", "light", "glow"]);

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const admin = await ownerId();
  if (!admin) return NextResponse.json({ error: "Not authorized." }, { status: 403 });

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const plan = body?.plan as string | undefined;
  // A membership given by hand. It has no payment behind it and never lapses.
  if (isTier(plan)) {
    const given = (await sql`
      update users set
        membership_since = case when ${plan} = 'listener' then null when membership is null or membership = 'listener' then strftime('%Y-%m-%dT%H:%M:%fZ','now') else membership_since end,
        membership = ${plan}
      where id = ${id} returning id
    `) as { id: string }[];
    if (!given.length) return NextResponse.json({ error: "User not found." }, { status: 404 });
    return NextResponse.json({ ok: true, userId: id, plan });
  }
  if (!plan || !VALID_PLANS.has(plan as Plan)) {
    return NextResponse.json({ error: "Invalid plan. Use free, light, or glow." }, { status: 400 });
  }

  const rows = (await sql`select id from users where id = ${id} limit 1`) as { id: string }[];
  if (!rows.length) return NextResponse.json({ error: "User not found." }, { status: 404 });

  const glow = plan === "glow" ? 1 : 0;
  const light = plan === "light" ? 1 : 0;
  const source = plan === "free" ? null : "admin";

  await sql`
    update users
    set is_subscriber = ${glow}, is_lights = ${light}, plus_source = ${source}
    where id = ${id}
  `;

  return NextResponse.json({ ok: true, userId: id, plan });
}
