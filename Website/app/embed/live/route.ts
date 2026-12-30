import { embedHeaders, stationPage } from "@/lib/embed-page";
import { shareOrigin } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** NEON Live on another website. What it plays comes from ./now. */
export async function GET(req: Request) {
  return new Response(stationPage(shareOrigin(req), "/embed/live"), { headers: embedHeaders() });
}
