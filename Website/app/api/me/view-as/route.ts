import { NextResponse } from "next/server";
import { requireCaller } from "@/lib/require-caller";
import { parseViewAs, resolveViewAs, VIEW_AS_COOKIE } from "@/lib/view-as";

export const runtime = "nodejs";

// Sets the "view as" test switch (approved owners only). Body: { viewAs: "admin" | "free" | "subscriber" }
export async function POST(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (caller.role !== "owner" || !caller.ownerApproved) return NextResponse.json({ error: "Only admins can switch views." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { viewAs?: unknown };
  const viewAs = parseViewAs(body.viewAs);
  if (!viewAs) return NextResponse.json({ error: "viewAs must be admin, free or subscriber." }, { status: 400 });
  const res = NextResponse.json({ view: resolveViewAs(caller.role, caller.ownerApproved, viewAs) });
  res.cookies.set(VIEW_AS_COOKIE, viewAs, { path: "/", sameSite: "lax", httpOnly: false, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
