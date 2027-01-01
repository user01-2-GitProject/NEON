import { NextResponse } from "next/server";
import { logOutEverywhere } from "@/lib/account-settings";
import { getSql } from "@/lib/db";
import { requireWebsiteCaller } from "@/lib/website-caller";

export const runtime = "nodejs";

// Log out of every browser and phone, this one included.
export async function DELETE(req: Request) {
  const caller = await requireWebsiteCaller(req);
  if (caller instanceof NextResponse) return caller;
  await logOutEverywhere(getSql(), caller.userId);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
