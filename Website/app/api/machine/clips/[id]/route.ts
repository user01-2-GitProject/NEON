import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { machineFor } from "@/lib/machine-jobs";
import { getStorage } from "@/lib/storage";
import { clipForMachine } from "@/lib/voice-donation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

// POST, with the machine's own key and the claim of the piece it holds (X-Claim):
// the clip of the donated voice that piece is in, as a 24 kHz mono 16-bit wav of
// 30 seconds at most. Only while the machine holds the piece and the voice is
// still given. The machine uses it for this one piece and keeps nothing.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!process.env.VOICE_DONATIONS) return NextResponse.json({ error: "Not found" }, { status: 404, headers: noStore });
  const machine = await machineFor(sql, req.headers.get("authorization"));
  if (!machine) return NextResponse.json({ error: "This machine's key isn't right, or it is switched off." }, { status: 401, headers: noStore });
  const clip = await clipForMachine(sql, getStorage(), machine.id, (await params).id, req.headers.get("x-claim") ?? "");
  if (!clip) return NextResponse.json({ error: "This piece isn't yours any more. Ask for the next one." }, { status: 409, headers: noStore });
  return new NextResponse(new Uint8Array(clip), { headers: { ...noStore, "Content-Type": "audio/wav" } });
}
