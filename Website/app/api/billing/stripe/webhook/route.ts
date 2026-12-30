import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { StripeApiError, stripeConfig, subscriptionInEvent, syncSubscription, verifySignature } from "@/lib/stripe-billing";
import { creditInEvent, syncCredit } from "@/lib/voice-credit-stripe";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Stripe's notifications. Public in middleware; the signature is the check.
// 2xx tells Stripe we're done; anything else makes it retry for up to 3 days.
export async function POST(req: Request) {
  const cfg = stripeConfig();
  if (!cfg) return NextResponse.json({ error: "Stripe isn't set up." }, { status: 503 });
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("stripe-signature"), cfg.webhookSecret))) {
    return NextResponse.json({ error: "Not allowed." }, { status: 400 });
  }
  const event = JSON.parse(raw);
  const subscriptionId = subscriptionInEvent(event);
  const credit = creditInEvent(event);
  if (!subscriptionId && !credit) return NextResponse.json({ received: true });
  try {
    if (subscriptionId) await syncSubscription(sql, cfg, subscriptionId);
    if (credit) await syncCredit(sql, cfg, credit);
  } catch (e) {
    // Something Stripe doesn't know will never succeed: drop it.
    if (e instanceof StripeApiError && e.status === 404) return NextResponse.json({ received: true });
    captureServerException(e, "stripe webhook");
    return NextResponse.json({ error: "Try again." }, { status: 503 });
  }
  return NextResponse.json({ received: true });
}
