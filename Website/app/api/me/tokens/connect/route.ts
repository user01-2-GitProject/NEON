import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { allowedAppRedirect, withParam } from "@/lib/me-tokens";
import { createConnectCode, validChallenge } from "@/lib/app-sign-in";

export const runtime = "nodejs";

// Browser sign-in for the native app: the app opens /mobile-connect with a PKCE
// challenge, the user confirms while signed in with a cookie session, and we
// redirect back to the app's deep link with a one-time code. The app trades the
// code (plus its PKCE verifier) for a token at /api/auth/mobile/exchange, so the
// redirect itself never carries a token.
// Cookie session only: a bearer token can't mint more tokens.
export async function POST(req: Request) {
  const session = await auth();
  const email = session?.user?.email?.toLowerCase();
  if (!email) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const form = await req.formData().catch(() => null);
  const redirect = allowedAppRedirect(form?.get("redirect"));
  const challenge = validChallenge(form?.get("challenge"));
  if (!redirect || !challenge) {
    return NextResponse.json({ error: "That sign-in link isn't one we trust. Start signing in again from the app." }, { status: 400 });
  }
  const rows = (await sql`select id from users where email = ${email} limit 1`) as { id: string }[];
  if (!rows[0]) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const code = await createConnectCode(sql, rows[0].id, email, challenge);
  return NextResponse.redirect(withParam(redirect, "code", code), {
    status: 303,
    headers: { "Cache-Control": "no-store" },
  });
}
