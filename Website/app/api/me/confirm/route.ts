import { NextResponse } from "next/server";
import { accountDeletionBlock } from "@/lib/account";
import { sendAccountCode, type CodeTarget } from "@/lib/account-codes";
import { emailChangeBlock } from "@/lib/account-settings";
import { normalizeEmail } from "@/lib/app-sign-in";
import { sql } from "@/lib/db";
import { plainMailer } from "@/lib/email";
import { createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { requireWebsiteCaller } from "@/lib/website-caller";

export const runtime = "nodejs";

const limiter = createLimiter("EMAIL_RATE_LIMIT");

// Sends the codes that an email change ({ purpose: "email", email }) or a
// deletion ({ purpose: "delete" }) asks for.
export async function POST(req: Request) {
  const caller = await requireWebsiteCaller(req);
  if (caller instanceof NextResponse) return caller;
  const body = (await req.json().catch(() => null)) as { purpose?: unknown; email?: unknown } | null;

  const codes: CodeTarget[] = [];
  if (body?.purpose === "delete") {
    const blocked = accountDeletionBlock(caller.role, caller.tokenLabel);
    if (blocked) return NextResponse.json({ error: blocked.error }, { status: blocked.status });
    codes.push({ userId: caller.userId, purpose: "delete", email: caller.email });
  } else if (body?.purpose === "email") {
    const email = normalizeEmail(body.email);
    if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    const blocked = emailChangeBlock(caller.email, email);
    if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });
    // Without this the next Google sign-in would open a new, empty account.
    const [user] = (await sql`select google_sub from users where id = ${caller.userId}`) as { google_sub: string | null }[];
    if (!user?.google_sub) {
      return NextResponse.json({ error: "First sign out and sign in with Google once more, so your Google sign-in keeps working after the change." }, { status: 409 });
    }
    codes.push({ userId: caller.userId, purpose: "email_old", email: caller.email }, { userId: caller.userId, purpose: "email_new", email });
  } else {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const hit = await limiter.hit(`account-code:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many codes. Wait a minute and try again." }, tooManyResponseInit(hit.retryAfterSeconds));
  const mail = await plainMailer();
  for (const target of codes) {
    const refused = await sendAccountCode(sql, target, { mail, secret: process.env.AUTH_SECRET || "" });
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
  }
  return NextResponse.json({ ok: true, sent_to: codes.map((c) => c.email) }, { headers: { "Cache-Control": "no-store" } });
}
