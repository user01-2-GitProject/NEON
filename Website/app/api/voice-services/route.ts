import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";
import { getMembershipConfig } from "@/lib/membership";
import { voiceKeyStatus } from "@/lib/personal-voice-keys";
import { voiceMenu } from "@/lib/voice-services";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The voice menu, for anyone (docs/MEMBERSHIP-CONTRACT.md, section 9).
export async function GET(req: Request) {
  const config = await getMembershipConfig();
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  const { saved } = caller ? await voiceKeyStatus(caller.userId) : { saved: {} };
  return NextResponse.json(
    { live: config.live, credit_open: config.creditOpen, services: voiceMenu(config.voiceServices, config.creditOpen, saved) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
