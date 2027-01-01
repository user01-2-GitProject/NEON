import { headers } from "next/headers";
import { canManageOwnShow } from "@/lib/show-access";
import { viewingAsOwner } from "@/lib/view-as-server";

/** Who is offered "Make a video clip": the person who made the show, and NEON's owners.
 * Nobody can sign in on a test copy, so there it is offered to everyone looking at it. */
export async function offersClip(session: { user?: object | null } | null | undefined, show: { user_id?: string | null }): Promise<boolean> {
  if (canManageOwnShow(session, show) || (await viewingAsOwner(session))) return true;
  return /^neon-pr-\d+[.-].*\.workers\.dev$/.test((await headers()).get("host") ?? "");
}
