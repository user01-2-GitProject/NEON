import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getMembershipConfig } from "@/lib/membership";
import { requireCaller } from "@/lib/require-caller";
import { creditHistory, creditState, creditToSpend, MICROS_PER_CENT, setCreditLimit } from "@/lib/voice-credit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The caller's prepaid voice credit and the monthly limit they set on it
// (docs/MEMBERSHIP-CONTRACT.md, section 11).
async function view(userId: string) {
  const config = await getMembershipConfig();
  const [state, history] = await Promise.all([creditState(sql, userId), creditHistory(sql, userId)]);
  const cents = (micros: number) => Math.floor(micros / MICROS_PER_CENT);
  return NextResponse.json({
    open: config.live && config.creditOpen,
    balance_cents: cents(state.balance),
    to_spend_cents: cents(creditToSpend(state)),
    spent_this_month_cents: Math.ceil(state.spentThisMonth / MICROS_PER_CENT),
    monthly_limit_cents: state.limit === null ? null : cents(state.limit),
    top_ups_cents: config.creditPacks,
    most_held_cents: config.creditMax,
    history: history.map((h) => ({ what: h.what, show_title: h.show_title, run_id: h.run_id, cents: Math.round(h.micros / MICROS_PER_CENT), at: h.at })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(req: Request) {
  const caller = await requireCaller(req);
  return caller instanceof NextResponse ? caller : view(caller.userId);
}

// Website sign-in only: an app key can't raise what may be spent.
export async function PUT(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (caller.tokenId) return NextResponse.json({ error: "Please sign in on the website to do this." }, { status: 403 });
  const body = (await req.json().catch(() => null)) as { monthly_limit_cents?: unknown } | null;
  const cents = body?.monthly_limit_cents;
  const { creditMax } = await getMembershipConfig();
  if (typeof cents !== "number" || !Number.isInteger(cents) || cents < 0 || cents > creditMax) {
    return NextResponse.json({ error: `Pick a monthly limit from $0 to $${Math.floor(creditMax / 100)}.` }, { status: 400 });
  }
  await setCreditLimit(sql, caller.userId, cents);
  return view(caller.userId);
}
