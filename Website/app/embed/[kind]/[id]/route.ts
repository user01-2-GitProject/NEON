import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { embedHeaders, noticePage, playerPage } from "@/lib/embed-page";
import { embedPath, pagePath, parseMoment } from "@/lib/share-links";
import { embedEpisode, embedsOff, findEpisode, findShow, shareOrigin } from "@/lib/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ kind: string; id: string }> };

// The player another website shows in a frame. next.config.mjs lets only
// /embed/ be framed, and middleware.ts lets only real players answer there.
export async function GET(req: Request, { params }: Params) {
  const { kind, id } = await params;
  const query = new URL(req.url).searchParams;
  const origin = shareOrigin(req);
  const html = (body: string, status = 200) => new Response(body, { status, headers: embedHeaders() });
  try {
    const row = kind === "episode" ? await findEpisode(sql, id) : kind === "show" ? await findShow(sql, id) : null;
    // A draft, a hidden show and a wrong address all get the same words.
    if (!row) return html(noticePage(origin, kind === "show" ? "This show isn't available right now." : "This episode isn't available right now."), 404);
    const show = { title: row.show_title, href: `${origin}${pagePath("show", row.show_id)}` };
    if (await embedsOff(sql, row.show_id)) {
      const href = "episodes" in row ? show.href : `${origin}${pagePath("episode", row.id)}`;
      return html(noticePage(origin, `${row.show_title} plays only on NEON.`, { label: "Listen on NEON", href }), 403);
    }
    const list = "episodes" in row ? row.episodes.map((e) => ({ ...row, ...e })) : [row];
    const episodes = list.map((e) => embedEpisode(e, origin)).filter((e) => e !== null);
    if (!episodes.length) return html(noticePage(origin, `${row.show_title} has no episodes to play yet.`, { label: "See the show", href: show.href }), 404);
    const widget = query.get("widget");
    return html(playerPage({
      kind: kind as "episode" | "show",
      origin,
      self: embedPath(kind as "episode" | "show", id),
      show,
      episodes,
      options: {
        start: parseMoment(query.get("t")),
        episode: query.get("ep")?.toLowerCase(),
        widget: widget === "bar" || widget === "corner" ? widget : null,
        resume: widget !== null && query.get("resume") === "1",
        rate: [1.25, 1.5, 2].find((r) => String(r) === query.get("r")),
        list: query.get("list") !== "0",
      },
    }));
  } catch (err) {
    sanitizeError(err, "embed");
    return new Response(noticePage(origin, "The player isn't working this minute."), { status: 503, headers: embedHeaders(0) });
  }
}
