import { NextResponse } from "next/server";
import { moderate } from "@/lib/moderation";
import { auth } from "@/auth";
import { currentCaller } from "@/lib/current-user";
import { getStorage } from "@/lib/storage";
import { sql } from "@/lib/db";
import { callerCanManageShow } from "@/lib/show-access";
import { uploadedCoverPath } from "@/lib/cover-upload";
import { fitCover } from "@/lib/cover-fit";
import { sanitizeError } from "@/lib/errors";
import { generateCover } from "@/lib/cover-generate";
import { createLimiter, tooManyResponseInit } from "@/lib/rate-limit";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

const coverArtLimiter = createLimiter("COVER_ART_RATE_LIMIT");

const MISSING_TABLE = "Cover uploads aren't switched on yet (the database needs one small update).";

// May this caller change the show's cover? Its creator or an owner; anyone
// else gets the same 404 as a missing show.
async function mayManage(req: Request, id: string): Promise<NextResponse | null> {
  return (await manager(req, id)).denied;
}

async function manager(req: Request, id: string): Promise<{ denied: NextResponse | null; isOwner: boolean }> {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return { denied: NextResponse.json({ error: "Please sign in first." }, { status: 401 }), isOwner: false };
  if (!(await callerCanManageShow(sql, id, caller))) return { denied: NextResponse.json({ error: "We couldn't find that show." }, { status: 404 }), isOwner: false };
  return { denied: null, isOwner: caller.role === "owner" && caller.ownerApproved };
}

// Upload a cover picture (form field "file"). Owners, and members for their
// own shows (the app's show settings). A JSON body draws one with AI: owners
// only. The picture is fitted to Apple's rules
// before it's stored, then served from /art/[id].
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  const { denied, isOwner } = await manager(req, id);
  if (denied) return denied;
  const shows = (await sql`select id, title, description, style_guide, hosts from shows where id = ${id}`) as {
    id: string;
    title: string;
    description: string;
    style_guide: string | null;
    hosts: { name: string }[] | null;
  }[];
  const show = shows[0];
  if (!show) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });

  let bytes: Buffer;
  if (req.headers.get("content-type")?.includes("application/json")) {
    // Each drawn cover costs NEON money, so members upload their own.
    if (!isOwner) return NextResponse.json({ error: "Upload your own picture for the cover." }, { status: 403 });
    const limit = await coverArtLimiter.hit("cover-art:show:" + id);
    if (!limit.ok) {
      return NextResponse.json({ error: "That's a lot of covers at once. Wait a minute and try again." }, tooManyResponseInit(limit.retryAfterSeconds));
    }
    try {
      bytes = await generateCover(show);
    } catch (err) {
      return NextResponse.json({ error: sanitizeError(err, "cover art generate") }, { status: 502 });
    }
  } else {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Pick a picture to upload." }, { status: 400 });
    }
    bytes = Buffer.from(await file.arrayBuffer());
  }
  // Any JPG or PNG is fitted to Apple's square and size rules here.
  const checked = fitCover(bytes);
  if ("error" in checked) return NextResponse.json({ error: checked.error }, { status: 400 });
  bytes = checked.bytes;
  // Members' uploaded pictures are checked before they go public; owners skip
  // it, and generated covers come from show text that was already checked.
  const uploaded = !req.headers.get("content-type")?.includes("application/json");
  if (uploaded && !isOwner) {
    const allowed = await moderate({ image: { bytes, contentType: checked.contentType } });
    if (!allowed.ok) return NextResponse.json({ error: allowed.reason }, { status: 422 });
  }
  if (new URL(req.url).searchParams.get("episode") === "1") {
    const version = crypto.randomUUID().replaceAll("-", "");
    const imageUrl = `/art/${id}?episode=${version}`;
    try {
      await getStorage().putEpisodeArt(version, bytes, checked.contentType);
      await sql`update shows set default_episode_art_url = ${imageUrl} where id = ${id}`;
      return NextResponse.json({ image_url: imageUrl });
    } catch (err) {
      sanitizeError(err, "default episode artwork");
      return NextResponse.json({ error: "Could not save the episode cover. Try again." }, { status: 503 });
    }
  }

  try {
    await sql`
      insert into show_artwork (show_id, content_type, data, updated_at)
      values (${id}, ${checked.contentType}, ${bytes}, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      on conflict (show_id) do update
        set content_type = excluded.content_type, data = excluded.data, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    `;
  } catch (err) {
    // Friendly JSON error, so the client surfaces it without a Sentry
    // capture (ShowArtworkForm throws the message straight from the
    // response) — report here so a broken cover store is visible in
    // Sentry, not just the server log. The response keeps its own
    // message: this is the table-not-ready case the owner can act on.
    sanitizeError(err, "artwork store");
    return NextResponse.json({ error: MISSING_TABLE }, { status: 503 });
  }
  const imageUrl = uploadedCoverPath(id);
  await sql`update shows set image_url = ${imageUrl} where id = ${id}`;
  return NextResponse.json({ image_url: imageUrl });
}

// Go back to the free cover made from the show's name.
export async function DELETE(req: Request, { params }: Params) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  const denied = await mayManage(req, id);
  if (denied) return denied;
  if (new URL(req.url).searchParams.get("episode") === "1") {
    await sql`update shows set default_episode_art_url = null where id = ${id}`;
    return NextResponse.json({ image_url: null });
  }
  await sql`delete from show_artwork where show_id = ${id}`.catch(() => undefined);
  await sql`update shows set image_url = null where id = ${id}`;
  return NextResponse.json({ image_url: null });
}
