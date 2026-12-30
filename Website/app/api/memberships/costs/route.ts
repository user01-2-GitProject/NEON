import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { ownerId } from "@/lib/token-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// What each member's episodes cost to make in one month, for owners.
// ?month=2026-12, or this month (UTC).
export async function GET(req: Request) {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const month = new URL(req.url).searchParams.get("month") ?? new Date().toISOString().slice(0, 7);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "Write the month like 2026-12." }, { status: 400 });
  const members = await sql`
    select c.user_id, u.email, count(case when c.kind = 'standard' then 1 end) as standard, count(case when c.kind = 'premium' then 1 end) as premium,
      round(sum(c.ai_usd), 4) as ai_usd, sum(c.voice_characters) as voice_characters
    from member_costs c join users u on u.id = c.user_id
    where substr(c.created_at, 1, 7) = ${month}
    group by c.user_id, u.email order by ai_usd desc, c.user_id
  `;
  return NextResponse.json({ month, members }, { headers: { "Cache-Control": "no-store" } });
}
