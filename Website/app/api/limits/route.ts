import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { DEFAULT_LIMITS, getLimits, parseLimitsInput, saveLimits, type Limits } from "@/lib/limits";
import { ownerId } from "@/lib/token-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function view(limits: Limits) {
  return {
    episodes_per_month: limits.episodesPerMonth,
    cost_cents_per_month: limits.costCentsPerMonth,
    defaults: { episodes_per_month: DEFAULT_LIMITS.episodesPerMonth, cost_cents_per_month: DEFAULT_LIMITS.costCentsPerMonth },
  };
}

// Owner-only: the free plan's monthly generation caps (defaults when unset).
export async function GET() {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  return NextResponse.json(view(await getLimits(sql)), { headers: { "Cache-Control": "no-store" } });
}

// Owner-only: { episodes_per_month, cost_cents_per_month }, both non-negative integers.
export async function POST(req: Request) {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const input = parseLimitsInput(await req.json().catch(() => null));
  if ("error" in input) return NextResponse.json({ error: input.error }, { status: 400 });
  await saveLimits(sql, input.limits);
  return NextResponse.json(view(await getLimits(sql)), { headers: { "Cache-Control": "no-store" } });
}
