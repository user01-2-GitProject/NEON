import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { PlayApiError, parseRtdn, playConfig, sameSecret, syncPurchase } from "@/lib/play-billing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Google Play Real-time Developer Notifications, pushed by Cloud Pub/Sub to
// https://www.needlesslyengineeredonlinenetwork.com/api/billing/play/rtdn?token=<PLAY_RTDN_TOKEN>
// Every notification re-reads the subscription from Google, so the message
// itself is only a hint. 2xx tells Pub/Sub we're done; 5xx makes it retry.
export async function POST(req: Request) {
  const secret = process.env.PLAY_RTDN_TOKEN;
  if (!sameSecret(new URL(req.url).searchParams.get("token"), secret)) {
    return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  }
  const cfg = playConfig();
  if (!cfg) return new NextResponse(null, { status: 204 });
  const note = parseRtdn(await req.json().catch(() => null));
  if (!note || note.packageName !== cfg.packageName) return new NextResponse(null, { status: 204 });
  try {
    await syncPurchase(sql, cfg, note.purchaseToken, null);
  } catch (e) {
    // A token Google doesn't know will never succeed: drop it. Anything else, retry.
    if (e instanceof PlayApiError && e.status === 400) return new NextResponse(null, { status: 204 });
    return NextResponse.json({ error: "Try again." }, { status: 503 });
  }
  return new NextResponse(null, { status: 204 });
}
