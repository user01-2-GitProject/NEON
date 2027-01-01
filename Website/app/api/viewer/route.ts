import { NextResponse } from "next/server";
import { getPreferences } from "@/lib/account-settings";
import { sql } from "@/lib/db";
import { getUserProfile } from "@/lib/profile";
import { requireCaller } from "@/lib/require-caller";
import { timeZoneCookie } from "@/lib/time-zone";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The header's profile circle on every page. Guests get { user: null } with a
// 200 rather than a 401, so a signed-out visit logs no error in the browser.
export async function GET(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return NextResponse.json({ user: null }, { headers });
  const [profile, { timezone }] = await Promise.all([getUserProfile(sql, caller.userId), getPreferences(sql, caller.userId)]);
  const isOwner = caller.role === "owner" && caller.ownerApproved;
  return NextResponse.json(
    {
      user: {
        email: caller.email,
        display_name: profile?.display_name ?? null,
        username: profile?.username ?? null,
        avatar_url: profile?.avatar_url ?? null,
        role: isOwner ? "owner" : "member",
      },
    },
    { headers: { ...headers, "Set-Cookie": timeZoneCookie(timezone) } },
  );
}
