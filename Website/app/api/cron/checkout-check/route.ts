import { NextResponse } from "next/server";
import { runCheckoutCheck } from "@/lib/checkout-check";
import { sql } from "@/lib/db";
import { PUBLIC_SITE_ORIGIN } from "@/lib/legacy-feeds";
import { stripeConfig } from "@/lib/stripe-billing";

export const runtime = "nodejs";

// Called by worker.ts when a checkout check was asked for, with CRON_SECRET.
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  }
  return NextResponse.json({ ran: await runCheckoutCheck(sql, stripeConfig(), PUBLIC_SITE_ORIGIN) });
}
