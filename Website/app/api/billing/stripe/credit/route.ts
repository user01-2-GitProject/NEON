import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getMembershipConfig } from "@/lib/membership";
import { createLimiter } from "@/lib/rate-limit";
import { requireCaller } from "@/lib/require-caller";
import { canBuy, stripeConfig } from "@/lib/stripe-billing";
import { creditState, MICROS_PER_CENT, sells } from "@/lib/voice-credit";
import { startTopUp } from "@/lib/voice-credit-stripe";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");
const no = (error: string, status: number) => NextResponse.json({ error }, { status });

// POST { cents } buys that much voice credit, once. Answers { url }, the address
// of Stripe's checkout page. Website sign-in only, not app keys.
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (caller.tokenId) return no("Please sign in on the website to do this.", 403);
  const cfg = stripeConfig();
  const config = await getMembershipConfig();
  const open = config.live && Object.values(config.voiceServices).some((s) => sells(s, config.creditOpen));
  if (!open || !canBuy(cfg, caller.role === "owner" && caller.ownerApproved)) return no("Voice credit isn't on sale yet.", 503);
  const cents = ((await req.json().catch(() => null)) as { cents?: unknown } | null)?.cents;
  if (typeof cents !== "number" || !config.creditPacks.includes(cents)) return no("Pick one of the amounts.", 400);
  if (!(await limiter.hit(`billing:${caller.userId}`)).ok) return no("Too many tries. Wait a minute.", 429);
  const { balance, limit } = await creditState(sql, caller.userId);
  if (limit === null) return no("Set a monthly limit first, so you decide how much can be spent.", 409);
  if (balance + cents * MICROS_PER_CENT > config.creditMax * MICROS_PER_CENT) return no(`You can hold up to $${Math.floor(config.creditMax / 100)} of voice credit at a time.`, 409);
  try {
    const url = await startTopUp(sql, cfg, { id: caller.userId, email: caller.email }, cents, new URL(req.url).origin);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    captureServerException(e, "voice credit checkout");
    return no("We couldn't open the checkout. Try again in a minute.", 502);
  }
}
