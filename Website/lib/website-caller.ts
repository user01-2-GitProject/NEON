import { NextResponse } from "next/server";
import type { Caller } from "@/lib/current-user";
import { requireCaller } from "@/lib/require-caller";

/** Someone signed in on the website itself: an app's or agent's key is refused. */
export async function requireWebsiteCaller(req: Request): Promise<Caller | NextResponse> {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse || !caller.tokenId) return caller;
  return NextResponse.json({ error: "Please sign in on the website to do this." }, { status: 403 });
}
