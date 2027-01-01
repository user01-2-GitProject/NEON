import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { effectiveRole } from "@/lib/auth";
import { normalizeEmail } from "@/lib/app-sign-in";
import { emailListCsv, emailSource, joinEmailList, leaveEmailList, removeTypedEmail, setChoiceByToken } from "@/lib/email-list";
import { clientIp, createLimiter, tooManyResponseInit } from "@/lib/rate-limit";
import { requireCaller } from "@/lib/require-caller";

export const runtime = "nodejs";

const limiter = createLimiter("AUTH_RATE_LIMIT");

// GET: the owner's download of everyone who said yes. From the website only,
// so a leaked app key can't fetch people's addresses.
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (effectiveRole(caller.role, caller.email) !== "owner" || !caller.ownerApproved || caller.tokenId) {
    return NextResponse.json({ error: "Only the owner can see this." }, { status: 403 });
  }
  const origin = (process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin).replace(/\/+$/, "");
  return new NextResponse(await emailListCsv(sql, origin), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="neon-email-list.csv"',
      "Cache-Control": "no-store",
    },
  });
}

// POST: say yes or no. Public, because leaving must never need a sign-in:
//   ?t=<token>            the link in an email. Takes them off, whatever the
//                         body is (mail apps send List-Unsubscribe=One-Click).
//   { on, source }        someone signed in, about their own address.
//   { email }             a typed address: can only be taken off, never added.
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { on?: unknown; source?: unknown; email?: unknown } | null;

  // Not rate limited: Gmail and Yahoo send everyone's opt-outs from a few
  // addresses, and a refused opt-out is the one thing that must not happen.
  const token = new URL(req.url).searchParams.get("t");
  if (token !== null) {
    const ok = await setChoiceByToken(sql, token, body?.on === true ? "on" : "off");
    return ok
      ? NextResponse.json({ ok: true })
      : NextResponse.json({ error: "That link doesn't match anyone on the list. Type your email below to come off it." }, { status: 404 });
  }

  if (body?.email !== undefined) {
    const limited = await limiter.hit(`email-list:${clientIp(req)}`);
    if (!limited.ok) return NextResponse.json({ error: "Too many tries. Wait a minute and try again." }, tooManyResponseInit(limited.retryAfterSeconds));
    const email = normalizeEmail(body.email);
    if (!email) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    // The same answer either way, so nobody can check who is on the list.
    await removeTypedEmail(sql, email);
    return NextResponse.json({ ok: true });
  }

  if (typeof body?.on !== "boolean") return NextResponse.json({ error: "Say yes or no." }, { status: 400 });
  const caller = await requireCaller(req, { requireWriteToken: true });
  if (caller instanceof NextResponse) return caller;
  if (body.on) await joinEmailList(sql, caller.email, emailSource(body.source));
  else await leaveEmailList(sql, caller.email, emailSource(body.source));
  return NextResponse.json({ ok: true });
}
