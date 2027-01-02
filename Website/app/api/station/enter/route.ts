import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DESK_COOKIE, deskIsHere, deskKeyOk } from "@/lib/station-door";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The test link: remembers the visitor for a month, then shows the desk. */
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!(await deskIsHere()) || !(await deskKeyOk(key))) return new NextResponse("Not found", { status: 404 });
  (await cookies()).set(DESK_COOKIE, key, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 86_400 });
  // A relative address, so the key isn't left in the address bar.
  return new NextResponse(null, { status: 303, headers: { Location: "/station", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
