import { runsShows } from "@/lib/auth";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { sql } from "@/lib/db";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// Downloads the episode script as Markdown — the file you feed to an external
// narrator (e.g. Muse) to render the audio. ?inline=1 shows it in the browser.
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  const rows = (await sql`
    select e.title, e.script, e.show_notes, e.status, s.user_id, s.is_active
    from episodes e join shows s on s.id = e.show_id where e.id = ${id}
  `) as { title: string; script: string; show_notes: string; status: string; user_id: string | null; is_active: number | boolean }[];

  const row = rows[0];
  if (!row) return new Response("Not found", { status: 404 });

  // A draft script is the owner's working copy: only a published episode of a
  // show that is up has a public script, the same one its episode page prints.
  // Anything else needs the owner's sign-in (or token).
  if (row.status !== "published" || !row.is_active) {
    const caller = await currentCaller({
      session: await auth(),
      authHeader: req.headers.get("authorization"),
      db: sql,
    });
    if (!caller || !(runsShows(caller) || (row.user_id && row.user_id === caller.userId))) {
      return new Response("Not found", { status: 404 });
    }
  }

  const md = [
    `# ${row.title}`,
    "",
    row.script || "",
    row.show_notes ? `\n---\n\n## Show notes\n\n${row.show_notes}` : "",
    "",
  ].join("\n");

  const safeTitle =
    row.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "episode";
  const inline = new URL(req.url).searchParams.get("inline");

  const headers: Record<string, string> = {
    "Content-Type": "text/markdown; charset=utf-8",
    "Cache-Control": "private, max-age=60",
    // Google should list the episode page, not this copy of its transcript.
    "X-Robots-Tag": "noindex",
  };
  if (!inline) {
    headers["Content-Disposition"] = `attachment; filename="${safeTitle}.md"`;
  }

  return new Response(md, { status: 200, headers });
}
