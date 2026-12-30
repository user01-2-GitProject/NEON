import { NextResponse } from "next/server";
import { getMembershipConfig, publicPlans, saveMembershipConfig } from "@/lib/membership";
import { ownerId } from "@/lib/token-owner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fresh = { headers: { "Cache-Control": "no-store" } };

// The four plans, for anyone (docs/MEMBERSHIP-CONTRACT.md, section 1).
// ?settings=1 gives an owner every setting.
export async function GET(req: Request) {
  const config = await getMembershipConfig();
  if (new URL(req.url).searchParams.get("settings") !== "1") return NextResponse.json(publicPlans(config), fresh);
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  return NextResponse.json({ settings: config }, fresh);
}

// Owners change prices, limits and the switches here. Only what is sent changes.
export async function PUT(req: Request) {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const saved = await saveMembershipConfig(await req.json().catch(() => null));
  if ("error" in saved) return NextResponse.json({ error: saved.error }, { status: 400 });
  return NextResponse.json({ settings: saved.config }, fresh);
}
