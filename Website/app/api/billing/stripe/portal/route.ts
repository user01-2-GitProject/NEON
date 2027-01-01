import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { createLimiter } from "@/lib/rate-limit";
import { requireCaller } from "@/lib/require-caller";
import { openPortal, stripeConfig } from "@/lib/stripe-billing";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// POST from the plans page. Answers { url }, Stripe's page where the caller
// changes card, switches plan, cancels or gets invoices.
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (caller.tokenId) return NextResponse.json({ error: "Please sign in on the website to do this." }, { status: 403 });
  const cfg = stripeConfig();
  if (!cfg) return NextResponse.json({ error: "Plans aren't on sale yet." }, { status: 503 });
  const hit = await limiter.hit(`billing:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  try {
    const body = (await req.json().catch(() => null)) as { cancel?: unknown; from?: unknown } | null;
    const url = await openPortal(sql, cfg, caller.userId, new URL(req.url).origin, {}, {
      cancel: body?.cancel === true,
      from: body?.from === "settings" ? "settings" : undefined,
    });
    if (!url) return NextResponse.json({ error: "You haven't bought a plan here." }, { status: 404 });
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    captureServerException(e, "stripe portal");
    return NextResponse.json({ error: "We couldn't open that page. Try again in a minute." }, { status: 502 });
  }
}
