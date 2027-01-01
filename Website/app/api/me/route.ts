import { NextResponse } from "next/server";
import { sql, getSql } from "@/lib/db";
import { accountDeletionBlock, deleteAccount } from "@/lib/account";
import { spendAccountCodes } from "@/lib/account-codes";
import { createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { getUserProfile } from "@/lib/profile";
import { requireCaller } from "@/lib/require-caller";
import { deleteStripeCustomer, stripeConfig } from "@/lib/stripe-billing";
import { getStorage } from "@/lib/storage";
import { takeBackAll } from "@/lib/voice-donation";
import { captureServerException } from "@/sentry.server.config";
import { resolveViewAs, VIEW_AS_COOKIE } from "@/lib/view-as";
import { cookies } from "next/headers";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  // The app sends its switch as a header; the website uses the cookie.
  const requested = req.headers.get("x-neon-view-as") ?? (await cookies()).get(VIEW_AS_COOKIE)?.value;
  const view = resolveViewAs(caller.role, caller.ownerApproved, requested);
  const profile = await getUserProfile(sql, caller.userId);
  return NextResponse.json(
    {
      user: {
        id: caller.userId,
        email: caller.email,
        role: view.role,
        realRole: view.realRole,
        viewAs: view.viewAs,
        plan: view.plan,
        display_name: profile?.display_name ?? null,
        username: profile?.username ?? null,
        avatar_url: profile?.avatar_url ?? null,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

const limiter = createLimiter("AUTH_RATE_LIMIT");

export async function DELETE(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  const blocked = accountDeletionBlock(caller.role, caller.tokenLabel);
  if (blocked) return NextResponse.json({ error: blocked.error }, { status: blocked.status });

  // On the website, a code from their email first (POST /api/me/confirm). The
  // phone app has its own sign-in and doesn't send one yet.
  if (!caller.tokenId) {
    const hit = await limiter.hit(`account-check:${caller.userId}`);
    if (!hit.ok) return NextResponse.json({ error: "Too many tries. Wait a minute." }, tooManyResponseInit(hit.retryAfterSeconds));
    const body = (await req.json().catch(() => null)) as { code?: unknown } | null;
    const refused = await spendAccountCodes(sql, [{ userId: caller.userId, purpose: "delete", email: caller.email, code: body?.code }], { secret: process.env.AUTH_SECRET || "" });
    if (refused) return NextResponse.json({ error: refused.error }, { status: refused.status });
  }

  // Cancel first: once the account is gone nobody could stop the payments.
  try {
    await deleteStripeCustomer(sql, stripeConfig(), caller.userId);
  } catch (e) {
    captureServerException(e, "cancel plan on account deletion");
    return NextResponse.json({ error: "We couldn't cancel your plan with Stripe, so your account wasn't deleted. Try again in a few minutes." }, { status: 502 });
  }
  try {
    // A voice they gave goes with them, sound and all.
    await takeBackAll(getSql(), getStorage(), caller.userId, "the account was deleted");
    await deleteAccount(getSql(), caller.userId, caller.email);
  } catch (e) {
    captureServerException(e, "account deletion");
    return NextResponse.json({ error: "We couldn't delete your account just now. Try again in a few minutes." }, { status: 502 });
  }
  return NextResponse.json({ ok: true });
}
