import { NextResponse } from "next/server";
import { spendAccountCodes } from "@/lib/account-codes";
import { changeEmail, emailChangeBlock } from "@/lib/account-settings";
import { normalizeEmail } from "@/lib/app-sign-in";
import { CONTACT_EMAIL } from "@/lib/contact";
import { getSql, sql } from "@/lib/db";
import { plainMailer } from "@/lib/email";
import { createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { stripeConfig, updateCustomerEmail } from "@/lib/stripe-billing";
import { requireWebsiteCaller } from "@/lib/website-caller";
import { captureServerException } from "@/sentry.server.config";

export const runtime = "nodejs";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// Changes the email, with a code from the old address and one from the new.
export async function PUT(req: Request) {
  const caller = await requireWebsiteCaller(req);
  if (caller instanceof NextResponse) return caller;
  const hit = await limiter.hit(`account-check:${caller.userId}`);
  if (!hit.ok) return NextResponse.json({ error: "Too many tries. Wait a minute." }, tooManyResponseInit(hit.retryAfterSeconds));
  const body = (await req.json().catch(() => null)) as { email?: unknown; code?: unknown; new_code?: unknown } | null;
  const email = normalizeEmail(body?.email);
  if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  const blocked = emailChangeBlock(caller.email, email);
  if (blocked) return NextResponse.json({ error: blocked }, { status: 409 });

  const refused = await spendAccountCodes(sql, [
    { userId: caller.userId, purpose: "email_old", email: caller.email, code: body?.code },
    { userId: caller.userId, purpose: "email_new", email, code: body?.new_code },
  ], { secret: process.env.AUTH_SECRET || "" });
  if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });

  // Said only to someone who can read that inbox.
  if (!(await changeEmail(getSql(), caller.userId, caller.email, email))) {
    return NextResponse.json({ error: "Another NEON account already uses that address." }, { status: 409 });
  }
  // The change is made. Neither of these may undo it.
  await updateCustomerEmail(sql, stripeConfig(), caller.userId, email).catch((e) => captureServerException(e, "email on Stripe"));
  try {
    await (await plainMailer())?.(caller.email, {
      subject: "The email on your NEON account was changed",
      text: `Your NEON account now uses a different email address, and this one no longer belongs to it.\n\nIf this wasn't you, write to ${CONTACT_EMAIL} right away.`,
    });
  } catch (e) {
    captureServerException(e, "email change notice");
  }
  return NextResponse.json({ ok: true, email }, { headers: { "Cache-Control": "no-store" } });
}
