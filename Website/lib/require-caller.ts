import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller, type Caller } from "@/lib/current-user";

// Resolve the caller for a route handler, or the 401 response when nobody
// is signed in. Same session-then-bearer resolution as currentCaller() —
// this just folds the five-line call plus the "Please sign in first."
// guard that every API route repeats into one spelling, so the guard text
// and the auth wiring can only drift in one place.
export async function requireCaller(req: Request, { requireWriteToken = false } = {}): Promise<Caller | NextResponse> {
  const caller = await currentCaller({
    session: await auth(),
    authHeader: req.headers.get("authorization"),
    db: sql,
    requireWriteToken,
  });
  return caller ?? NextResponse.json({ error: "Please sign in first." }, { status: 401 });
}
