import { cookies } from "next/headers";
import { sql } from "@/lib/db";
import { effectiveRole } from "@/lib/auth";
import { resolveViewAs, VIEW_AS_COOKIE, type ResolvedView } from "@/lib/view-as";

type SessionLike = { user?: object | null } | null | undefined;

export async function viewForSession(session: SessionLike): Promise<ResolvedView> {
  const jar = await cookies();
  const user = session?.user as { role?: string; email?: string } | undefined;
  // The session carries the role but not the approval flag, and the JWT is
  // minted at sign-in — so read owner_approved fresh from the users table
  // (the isLiveOwner predicate). Fail closed: no row, no approval, no
  // owner view. This is what app/live/[sessionId]/page.tsx already did
  // inline; the check belongs here so every gated page gets it.
  let ownerApproved = false;
  const role = effectiveRole(user?.role, user?.email);
  if (role === "owner" && user?.email) {
    try {
      const rows = (await sql`
        select role, owner_approved from users where email = ${user.email.toLowerCase()} limit 1
      `) as { role: string; owner_approved: boolean }[];
      ownerApproved = rows[0]?.role === "owner" && rows[0]?.owner_approved === true;
    } catch {
      ownerApproved = false;
    }
  }
  return resolveViewAs(role, ownerApproved, jar.get(VIEW_AS_COOKIE)?.value);
}

/** True when the signed-in user is an owner AND is viewing as Admin. */
export async function viewingAsOwner(session: SessionLike): Promise<boolean> {
  return (await viewForSession(session)).role === "owner";
}
