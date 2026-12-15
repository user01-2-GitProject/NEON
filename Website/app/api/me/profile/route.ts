import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { getUserProfile, parseDisplayName, parseUsername, saveUserProfile } from "@/lib/profile";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  const profile = await getUserProfile(sql, caller.userId);
  if (!profile) return NextResponse.json({ error: "User not found." }, { status: 404 });
  return NextResponse.json({ profile }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const input = body as { display_name?: unknown; username?: unknown };
  const displayNameParsed = parseDisplayName(input.display_name);
  if (typeof displayNameParsed === "object" && displayNameParsed && "error" in displayNameParsed) {
    return NextResponse.json({ error: displayNameParsed.error }, { status: 400 });
  }
  const usernameParsed = parseUsername(input.username);
  if (typeof usernameParsed === "object" && usernameParsed && "error" in usernameParsed) {
    return NextResponse.json({ error: usernameParsed.error }, { status: 400 });
  }

  try {
    const saved = await saveUserProfile(sql, caller.userId, {
      display_name: displayNameParsed,
      username: usernameParsed,
    });
    if ("error" in saved) return NextResponse.json({ error: saved.error }, { status: saved.status });
    return NextResponse.json({ profile: saved });
  } catch (err) {
    // Without this the route 500s with a non-JSON body and the panel can only
    // say "Failed to save profile". Keep a readable message in the response.
    console.error("PATCH /api/me/profile failed:", err);
    return NextResponse.json(
      { error: "Could not save your profile right now. Please try again." },
      { status: 500 },
    );
  }
}
