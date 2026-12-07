import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { exchangeConnectCode } from "@/lib/app-sign-in";
import { clientIp, createLimiter, tooManyResponseInit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// The app trades the one-time code from /mobile-connect, plus the PKCE verifier
// it generated before opening the browser, for its API token.
export async function POST(req: Request) {
  const limited = await limiter.hit(`exchange:${clientIp(req)}`);
  if (!limited.ok) return NextResponse.json({ error: "Too many sign-in tries. Please wait a minute and try again." }, tooManyResponseInit(limited.retryAfterSeconds));
  const body = (await req.json().catch(() => null)) as { code?: unknown; verifier?: unknown } | null;
  const result = await exchangeConnectCode(sql, { code: body?.code, verifier: body?.verifier });
  return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
