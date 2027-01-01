import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { liveMemberships, memberState, standardCeiling } from "@/lib/membership";
import { getPlanLimits, getUsage, planOf } from "@/lib/limits";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The caller's generation usage over the last 30 days and their plan's caps
// (null for owners, who are unlimited). A read, so any valid token may call it.
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const isOwner = caller.role === "owner" && caller.ownerApproved;
  const memberships = isOwner ? null : await liveMemberships();
  if (memberships) {
    // Today's standard episodes, over all of their shows. GET /api/me/membership has the whole picture.
    const { usage, rules } = await memberState(sql, caller.userId, memberships);
    return NextResponse.json(
      { episodes_used: usage.standard, cost_cents_used: 0, episode_limit: standardCeiling(rules), cost_limit: null, role: "member" },
      { headers: { "Cache-Control": "no-store" } },
    );
  }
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
