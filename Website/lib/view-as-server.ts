import { cookies } from "next/headers";
import { resolveViewAs, VIEW_AS_COOKIE, type ResolvedView } from "@/lib/view-as";

type SessionLike = { user?: object | null } | null | undefined;

export async function viewForSession(session: SessionLike): Promise<ResolvedView> {
  const jar = await cookies();
  return resolveViewAs((session?.user as { role?: string } | undefined)?.role, jar.get(VIEW_AS_COOKIE)?.value);
}

/** True when the signed-in user is an owner AND is viewing as Admin. */
export async function viewingAsOwner(session: SessionLike): Promise<boolean> {
  return (await viewForSession(session)).role === "owner";
}
