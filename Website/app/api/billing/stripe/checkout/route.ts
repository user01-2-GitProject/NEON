import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { isPaidPlan } from "@/lib/plans";
import { createLimiter } from "@/lib/rate-limit";
import { requireCaller } from "@/lib/require-caller";
import { canBuy, PurchaseError, startCheckout, stripeConfig } from "@/lib/stripe-billing";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// POST { plan: "light" | "glow" } from the plans page. Answers { url }, the
// address of Stripe's checkout page. Website sign-in only, not app keys.
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (caller.tokenId) return NextResponse.json({ error: "Please sign in on the website to do this." }, { status: 403 });
  const cfg = stripeConfig();
  if (!canBuy(cfg, caller.role === "owner" && caller.ownerApproved)) {
    return NextResponse.json({ error: "Plans aren't on sale yet." }, { status: 503 });
  }
  const plan = ((await req.json().catch(() => null)) as { plan?: unknown } | null)?.plan;
  if (!isPaidPlan(plan)) return NextResponse.json({ error: "Pick a plan." }, { status: 400 });
  const hit = await limiter.hit(`billing:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  try {
    const url = await startCheckout(sql, cfg, { id: caller.userId, email: caller.email }, plan, new URL(req.url).origin);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PurchaseError) return NextResponse.json({ error: e.message }, { status: 409 });
    captureServerException(e, "stripe checkout");
    return NextResponse.json({ error: "We couldn't open the checkout. Try again in a minute." }, { status: 502 });
  }
}
