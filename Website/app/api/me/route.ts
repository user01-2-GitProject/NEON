import { NextResponse } from "next/server";
import { sql, getSql } from "@/lib/db";
import { accountDeletionBlock, deleteAccount } from "@/lib/account";
import { getUserProfile } from "@/lib/profile";
import { requireCaller } from "@/lib/require-caller";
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

export async function DELETE(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  const blocked = accountDeletionBlock(caller.role, caller.tokenLabel);
  if (blocked) return NextResponse.json({ error: blocked.error }, { status: blocked.status });

  await deleteAccount(getSql(), caller.userId, caller.email);
  return NextResponse.json({ ok: true });
}
