import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { getPaidCaps } from "@/lib/limits";
import { BillingError, PlayApiError, playConfig, plusStatus, syncPurchase } from "@/lib/play-billing";
import { createLimiter } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// POST { purchaseToken } from the app after Play's billing sheet succeeds.
// The token is checked with Google; the app only finishes the transaction
// once this answers 200 with plus.active.
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const cfg = playConfig();
  if (!cfg) return NextResponse.json({ error: "NEON Glow isn't on sale yet." }, { status: 503 });

  const hit = await limiter.hit(`billing:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });

  const body = (await req.json().catch(() => null)) as { purchaseToken?: unknown } | null;
  const token = body?.purchaseToken;
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) {
    return NextResponse.json({ error: "Missing purchase token." }, { status: 400 });
  }
  try {
    await syncPurchase(sql, cfg, token, caller.userId);
  } catch (e) {
    if (e instanceof BillingError || e instanceof PlayApiError) {
      return NextResponse.json({ error: e.message }, { status: e.status === 400 || e.status === 409 ? e.status : 502 });
    }
    throw e;
  }
  const caps = await getPaidCaps(sql, "glow");
  return NextResponse.json(await plusStatus(sql, caller.userId, { shows: caps.shows, episodesPerMonth: caps.episodesPerMonth }), {
    headers: { "Cache-Control": "no-store" },
  });
}
