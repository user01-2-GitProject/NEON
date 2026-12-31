import { NextResponse } from "next/server";
import { checkKeys } from "@/lib/openrouter-check";
import { pickOpenRouterKey } from "@/lib/openrouter-key";
import { getSettings } from "@/lib/settings";
import { ownerId } from "@/lib/token-owner";

export const runtime = "nodejs";

// Owner-only: whether each OpenRouter key works, and whether they share an
// account. Never a key, or whose account it is.
export async function POST() {
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  return NextResponse.json(await checkKeys(pickOpenRouterKey(await getSettings(), process.env)));
}
