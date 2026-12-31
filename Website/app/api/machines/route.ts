import { NextResponse } from "next/server";
import { ownerId } from "@/lib/token-owner";
import { sql } from "@/lib/db";
import { addMachine, helpsAfterOk, listMachines, machineNameOk } from "@/lib/machine-jobs";
import { getMembershipConfig } from "@/lib/membership";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fresh = { headers: { "Cache-Control": "no-store" } };
const refused = () => NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });

// Owners only. GET: NEON's machines and which shows they read.
export async function GET() {
  if (!(await ownerId())) return refused();
  const [machines, { machineShows }] = await Promise.all([listMachines(sql), getMembershipConfig()]);
  return NextResponse.json({ machines, shows: machineShows }, fresh);
}

// POST { name, helps_after }: adds a machine. Its key is in this answer and nowhere else.
export async function POST(req: Request) {
  if (!(await ownerId())) return refused();
  const body = (await req.json().catch(() => null)) as { name?: unknown; helps_after?: unknown } | null;
  const helpsAfter = body?.helps_after ?? 0;
  if (!machineNameOk(body?.name)) return NextResponse.json({ error: "Give the machine a name of up to 40 letters." }, { status: 400 });
  if (!helpsAfterOk(helpsAfter)) return NextResponse.json({ error: "Seconds before it helps: a whole number up to 3600." }, { status: 400 });
  const { id, key } = await addMachine(sql, body!.name as string, helpsAfter);
  return NextResponse.json({ id, key }, { status: 201, ...fresh });
}
