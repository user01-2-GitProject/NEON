import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { getUserProfile } from "@/lib/profile";
import { requireCaller } from "@/lib/require-caller";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The header's profile circle on every page. Guests get { user: null } with a
// 200 rather than a 401, so a signed-out visit logs no error in the browser.
export async function GET(req: Request) {
  const headers = { "Cache-Control": "no-store" };
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return NextResponse.json({ user: null }, { headers });
  const profile = await getUserProfile(sql, caller.userId);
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
    { headers },
  );
}
