import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { verifyEmailCode } from "@/lib/app-sign-in";
import { clientIp, createLimiter, tooManyResponseInit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// Email sign-in step 2: trade the emailed code for the app's API token.
export async function POST(req: Request) {
  const limited = await limiter.hit(`email-verify:${clientIp(req)}`);
  if (!limited.ok) return NextResponse.json({ error: "Too many sign-in tries. Please wait a minute and try again." }, tooManyResponseInit(limited.retryAfterSeconds));
  const body = (await req.json().catch(() => null)) as { email?: unknown; code?: unknown } | null;
  const result = await verifyEmailCode(sql, { email: body?.email, code: body?.code }, { secret: process.env.AUTH_SECRET || "" });
  return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
