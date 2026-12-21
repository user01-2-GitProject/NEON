import { NextResponse } from "next/server";
import { requireCaller } from "@/lib/require-caller";
import { runsShows } from "@/lib/auth";
import type { Caller } from "@/lib/current-user";

/** The caller when they're an approved owner or staff, else the error to return. */
export async function requireStaff(req: Request): Promise<Caller | NextResponse> {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  if (!runsShows(caller)) return NextResponse.json({ error: "Only the owner or staff can see this." }, { status: 403 });
  return caller;
}
