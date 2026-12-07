import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { bearerToken } from "@/lib/api-tokens";
import { revokeBearerToken } from "@/lib/app-sign-in";

export const runtime = "nodejs";

// Sign out from the app: revoke the token it's holding so it can't be reused.
// Idempotent: an unknown or already-revoked token still answers ok.
export async function POST(req: Request) {
  const raw = bearerToken(req.headers.get("authorization"));
  if (!raw) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  await revokeBearerToken(sql, raw);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
