import { stationNow } from "@/lib/station";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What the station is playing this second (lib/station.ts). */
export async function GET() {
  return Response.json(await stationNow(), { headers: { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}
