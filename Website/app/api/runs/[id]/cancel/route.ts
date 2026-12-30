import { runsShows } from "@/lib/auth";
import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

// Stop an episode that's being made ("Generate now" -> Cancel). The run is
// marked cancelled, so the script writer and the audio steps (which only
// write while a run is 'running') stop saving, and a draft it already made is
// removed. The show's creator or an approved owner may cancel; anyone else
// gets the same 404 as a missing run. A cancelled run doesn't count toward
// the daily episode cap (lib/limits.ts counts done and running runs only).
export async function POST(req: Request, { params }: Params) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const { id } = await params;
  const isOwner = runsShows(caller);

  const rows = (await sql`
    update runs set status = 'cancelled', error = 'Cancelled', finished_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    where id = ${id}
      and (status = 'running'
        -- Waiting in line for the free AI.
        or (status = 'queued' and queued_at is not null)
        -- Script written, audio not made yet: still cancellable.
        or (status = 'done' and exists (select 1 from episodes e where e.id = runs.episode_id and e.status = 'draft')))
      and exists (select 1 from shows s where s.id = runs.show_id and (s.user_id = ${caller.userId} or ${isOwner}))
    returning episode_id
  `) as { episode_id: string | null }[];
  if (!rows[0]) {
    const seen = (await sql`
      select r.status from runs r join shows s on s.id = r.show_id
      where r.id = ${id} and (s.user_id = ${caller.userId} or ${isOwner})
    `) as { status: string }[];
    if (!seen[0]) return NextResponse.json({ error: "We couldn't find that run." }, { status: 404 });
    // Already finished, failed or cancelled: nothing left to stop.
    return NextResponse.json({ status: seen[0].status, cancelled: seen[0].status === "cancelled" });
  }
  const episodeId = rows[0].episode_id;
  if (episodeId) {
    await getStorage().deletePieces(id);
    await sql`delete from episodes where id = ${episodeId} and status = 'draft'`;
  }
  return NextResponse.json({ status: "cancelled", cancelled: true });
}
