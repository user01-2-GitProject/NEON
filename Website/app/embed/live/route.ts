import { embedHeaders, stationPage } from "@/lib/embed-page";
import { shareOrigin } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** NEON Live on another website. What it plays comes from ./now. */
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams;
  const widget = query.get("widget");
  return new Response(stationPage(shareOrigin(req), "/embed/live", {
    widget: widget === "bar" || widget === "corner" ? widget : null,
    resume: widget !== null && query.get("resume") === "1",
  }), { headers: embedHeaders() });
}
