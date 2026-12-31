import { NextResponse } from "next/server";
import { TEST_COOKIE, donationsAre, no, testerFor } from "@/lib/voice-donation-door";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The test link, on previews only: lets one browser in as the made-up member it is for.
export async function GET(req: Request) {
  if ((await donationsAre()) !== "test") return no(404, "Not found");
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!(await testerFor(key))) return no(404, "Not found");
  const res = new NextResponse(null, { status: 303, headers: { Location: "/voices/donate", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" } });
  res.cookies.set(TEST_COOKIE, key, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 30 * 86400 });
  return res;
}
