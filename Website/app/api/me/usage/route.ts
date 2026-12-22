import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { getPlanLimits, getUsage, planOf } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The caller's generation usage over the last 30 days and their plan's caps
// (null for owners, who are unlimited). A read, so any valid token may call it.
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const isOwner = caller.role === "owner" && caller.ownerApproved;
  const [usage, limits] = await Promise.all([getUsage(sql, caller.userId), isOwner ? null : planOf(sql, caller.userId).then((plan) => getPlanLimits(sql, plan))]);
  return NextResponse.json(
    {
      episodes_used: usage.episodes,
      cost_cents_used: usage.costCents,
      episode_limit: limits?.episodesPerMonth ?? null,
      cost_limit: limits?.costCentsPerMonth ?? null,
      role: isOwner ? "owner" : "member",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
