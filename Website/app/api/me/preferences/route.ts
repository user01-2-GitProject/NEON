import { NextResponse } from "next/server";
import { getPreferences, parseTimeZone, savePreferences, type Preferences } from "@/lib/account-settings";
import { getSql, sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { timeZoneCookie } from "@/lib/time-zone";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  return NextResponse.json(await getPreferences(sql, caller.userId), { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const body = (await req.json().catch(() => null)) as { timezone?: unknown; notifications?: unknown } | null;
  const change: Partial<Preferences> = {};
  if (body?.timezone !== undefined) {
    const zone = parseTimeZone(body.timezone);
    if (zone === undefined) return NextResponse.json({ error: "Pick a time zone from the list." }, { status: 400 });
    change.timezone = zone;
  }
  if (body?.notifications !== undefined) {
    if (typeof body.notifications !== "boolean") return NextResponse.json({ error: "Notifications are either on or off." }, { status: 400 });
    change.notifications = body.notifications;
  }
  await savePreferences(getSql(), caller.userId, change);
  const headers: Record<string, string> = { "Cache-Control": "no-store" };
  if (change.timezone !== undefined) headers["Set-Cookie"] = timeZoneCookie(change.timezone);
  return NextResponse.json(await getPreferences(sql, caller.userId), { headers });
}
