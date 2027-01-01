import { NextResponse } from "next/server";
import { keyRefused, noteCheckoutTrouble } from "@/lib/checkout-check";
import { sql } from "@/lib/db";
import { getMembershipConfig } from "@/lib/membership";
import { isPaidTier } from "@/lib/membership-plans";
import { isPaidPlan } from "@/lib/plans";
import { createLimiter } from "@/lib/rate-limit";
import { requireCaller } from "@/lib/require-caller";
import { canBuy, PurchaseError, startCheckout, stripeConfig } from "@/lib/stripe-billing";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// POST { plan: "creator" | "producer" | "network" }, whichever are sold (or "light" | "glow" while the
// memberships are off) from the plans page. Answers { url }, the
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
  // The memberships and the old plans are never on sale at the same time.
  const memberships = await getMembershipConfig();
  if (isPaidTier(plan) ? !(memberships.live && memberships.onSale && memberships.plans[plan].sold) : isPaidPlan(plan) && memberships.live) {
    return NextResponse.json({ error: isPaidTier(plan) ? (memberships.live && memberships.onSale ? `${memberships.plans[plan].name} isn't on sale yet.` : "Plans aren't on sale yet.") : "That plan isn't sold any more. Pick one of the new ones." }, { status: 503 });
  }
  const wanted = isPaidTier(plan) ? { tier: plan, cents: memberships.plans[plan].cents } : isPaidPlan(plan) ? plan : null;
  if (!wanted) return NextResponse.json({ error: "Pick a plan." }, { status: 400 });
  const hit = await limiter.hit(`billing:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  try {
    const url = await startCheckout(sql, cfg, { id: caller.userId, email: caller.email }, wanted, new URL(req.url).origin);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof PurchaseError) return NextResponse.json({ error: e.message }, { status: 409 });
    captureServerException(e, "stripe checkout");
    await noteCheckoutTrouble(sql, typeof wanted === "string" ? wanted : wanted.tier, e);
    // Waiting a minute only helps when it isn't our own set-up.
    if (keyRefused(e)) return NextResponse.json({ error: "The checkout isn't working right now. You haven't been charged." }, { status: 502 });
    return NextResponse.json({ error: "We couldn't open the checkout. Try again in a minute." }, { status: 502 });
  }
}
