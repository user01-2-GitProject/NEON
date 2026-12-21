import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { fitCover } from "@/lib/cover-fit";
import { moderate } from "@/lib/moderation";
import { sql } from "@/lib/db";
import { episodeArtPath, isEpisodeId } from "@/lib/episode-art";
import { sanitizeError } from "@/lib/errors";
import { callerCanManageShow } from "@/lib/show-access";
import { EPISODE_ART_NEEDS_BUCKET, getStorage } from "@/lib/storage";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const NOT_FOUND = "We couldn't find that episode.";

// The episode, if the caller may change it: the show's creator, or an owner.
// Anyone else gets the same 404 as a missing episode.
async function manageableEpisode(req: Request, id: string) {
  if (!isEpisodeId(id)) return { error: NextResponse.json({ error: NOT_FOUND }, { status: 404 }) };
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return { error: NextResponse.json({ error: "Please sign in first." }, { status: 401 }) };
  const rows = (await sql`select id, show_id from episodes where id = ${id}`) as { id: string; show_id: string }[];
  if (!rows[0] || !(await callerCanManageShow(sql, rows[0].show_id, caller))) {
    return { error: NextResponse.json({ error: NOT_FOUND }, { status: 404 }) };
  }
  return { episode: rows[0], isOwner: caller.role === "owner" && caller.ownerApproved };
}

// Upload a picture for one episode (form field "file"). Fitted to the same rules
// as a show cover (square JPG or PNG, 1400 to 3000 px, Apple's rules), stored in R2.
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const found = await manageableEpisode(req, id);
  if ("error" in found) return found.error;

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "Pick a picture to upload." }, { status: 400 });
  }
  // Any JPG or PNG is fitted to Apple's square and size rules here.
  const checked = fitCover(Buffer.from(await file.arrayBuffer()));
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  const bytes = checked.bytes;
  // Members' pictures are checked before they go public; owners skip it.
  if (!found.isOwner) {
    const allowed = await moderate({ image: { bytes, contentType: checked.contentType } });
    if (!allowed.ok) return NextResponse.json({ error: allowed.reason }, { status: 422 });
  }
  const version = crypto.randomUUID().replaceAll("-", "");

  try {
    await getStorage().putEpisodeArt(version, bytes, checked.contentType);
  } catch (err) {
    sanitizeError(err, "episode artwork store");
    const message = err instanceof Error && err.message === EPISODE_ART_NEEDS_BUCKET
      ? EPISODE_ART_NEEDS_BUCKET
      : "We couldn't save that picture. Try again in a minute.";
    return NextResponse.json({ error: message }, { status: 503 });
  }
  const imageUrl = episodeArtPath(found.episode.id, version);
  await sql`update episodes set image_url = ${imageUrl} where id = ${found.episode.id}`;
  return NextResponse.json({ image_url: imageUrl });
}

// Go back to the show's cover for this episode.
export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  const found = await manageableEpisode(req, id);
  if ("error" in found) return found.error;
  await sql`update episodes set image_url = null where id = ${found.episode.id}`;
  return NextResponse.json({ image_url: null });
}
