import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { normalizeEmail, requestEmailCode } from "@/lib/app-sign-in";
import { signInCodeSender } from "@/lib/email";
import { clientIp, createLimiter, tooManyResponseInit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const ipLimiter = createLimiter("AUTH_RATE_LIMIT");
const emailLimiter = createLimiter("EMAIL_RATE_LIMIT");
const TOO_MANY = "Too many sign-in tries. Please wait a minute and try again.";

// Email sign-in step 1: mail a 6-digit code. Works for new and existing
// accounts alike (signing in with a new address creates the account).
export async function POST(req: Request) {
  const byIp = await ipLimiter.hit(`email-start:${clientIp(req)}`);
  if (!byIp.ok) return NextResponse.json({ error: TOO_MANY }, tooManyResponseInit(byIp.retryAfterSeconds));
  const body = (await req.json().catch(() => null)) as { email?: unknown } | null;
  const email = normalizeEmail(body?.email);
  if (email) {
    const byEmail = await emailLimiter.hit(`email:${email}`);
    if (!byEmail.ok) return NextResponse.json({ error: TOO_MANY }, tooManyResponseInit(byEmail.retryAfterSeconds));
  }
  const result = await requestEmailCode(sql, body?.email, {
    send: await signInCodeSender(),
    secret: process.env.AUTH_SECRET || "",
  });
  return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
}
