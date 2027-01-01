import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { allowances, makingNow } from "@/lib/free-queue";
import { getMembershipConfig, memberState, publicPlan } from "@/lib/membership";
import { runsShows } from "@/lib/auth";
import { requireCaller } from "@/lib/require-caller";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The caller's plan, what is left of it and what is being made for them
// (docs/MEMBERSHIP-CONTRACT.md, section 2). ?show= asks about one show.
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const config = await getMembershipConfig();
  const [state, making] = await Promise.all([memberState(sql, caller.userId, config), makingNow(sql, caller.userId, config)]);
  return NextResponse.json(
    { live: config.live, plan: publicPlan(config, state.tier), ...allowances(state, runsShows(caller), new URL(req.url).searchParams.get("show")), making },
    { headers: { "Cache-Control": "no-store" } },
  );
}
