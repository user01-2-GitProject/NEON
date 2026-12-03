import { auth } from "@/auth";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { parseViewAs, resolveViewAs, VIEW_AS_COOKIE } from "@/lib/view-as";

export const runtime = "nodejs";

// Sets the "view as" test switch (owners only). Body: { viewAs: "admin" | "free" | "subscriber" }
export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  if (caller.role !== "owner") return NextResponse.json({ error: "Only admins can switch views." }, { status: 403 });
  const body = (await req.json().catch(() => ({}))) as { viewAs?: unknown };
  const viewAs = parseViewAs(body.viewAs);
  if (!viewAs) return NextResponse.json({ error: "viewAs must be admin, free or subscriber." }, { status: 400 });
  const res = NextResponse.json({ view: resolveViewAs(caller.role, viewAs) });
  res.cookies.set(VIEW_AS_COOKIE, viewAs, { path: "/", sameSite: "lax", httpOnly: false, secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 30 });
  return res;
}
