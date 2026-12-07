import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { clientIp, createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { allowedGoogleAudiences, exchangeGoogleIdToken, fetchGoogleTokenInfo } from "@/lib/mobile-auth";

export const runtime = "nodejs";

// Sign-in attempts per IP, counted by Cloudflare (see lib/rate-limit.ts).
const limiter = createLimiter("AUTH_RATE_LIMIT");

export async function POST(req: Request) {
  const limited = await limiter.hit(`google:${clientIp(req)}`);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many sign-in tries. Please wait a minute and try again." },
      tooManyResponseInit(limited.retryAfterSeconds),
    );
  }
  const body = await req.json().catch(() => null);
  const idToken = (body as { id_token?: unknown } | null)?.id_token;
  const result = await exchangeGoogleIdToken({
    idToken,
    allowedAudiences: allowedGoogleAudiences(),
    db: sql,
    verify: (t) => fetchGoogleTokenInfo(t),
  });
  return NextResponse.json(result.body, {
    status: result.status,
    headers: { "Cache-Control": "no-store" },
  });
}
