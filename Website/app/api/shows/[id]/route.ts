import { NextResponse } from "next/server";
import { councilRequired } from "@/lib/research";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { callerCanManageShow } from "@/lib/show-access";
import { isCadence, restartSlot } from "@/lib/cadence";
import { scheduleError } from "@/lib/schedule";
import { parseImageUrl } from "@/lib/show-image";
import { parseListenLink } from "@/lib/listen-links";
import { parseGenreTags } from "@/lib/admin-schedule";
import { getStorage } from "@/lib/storage";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  // The full show row is owner workbench data (style guide, feed token,
  // owner id, next run): the public show page shows only the public fields,
  // so this read gates the same way as the spec route — managers only, and
  // 404 for everyone else so it never confirms the show exists.
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  const rows = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? ((await sql`select * from shows where id = ${id}`) as Show[]) : [];
  if (!rows[0]) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  return NextResponse.json({ show: rows[0] });
}

export async function PATCH(req: Request, { params }: Params) {
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  const owner = caller?.role === "owner";
  // Staff may edit a show's settings, but these flags stay owner-only.
  if (!owner && (body.is_official !== undefined || body.fact_check_strict !== undefined || body.made_with_muse !== undefined)) {
    return NextResponse.json({ error: "Only the owner can change that." }, { status: 403 });
  }

  const existing = (await sql`select * from shows where id = ${id}`) as Show[];
  const show = existing[0];
  if (!show) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });

  const title = body.title !== undefined ? body.title.toString().trim() || show.title : show.title;
  const description = body.description !== undefined ? body.description.toString() : show.description;
  const styleGuide = body.style_guide !== undefined ? body.style_guide.toString() : show.style_guide;
  const voiceId = body.voice_id !== undefined ? (body.voice_id ? body.voice_id.toString() : null) : show.voice_id;
  const cadence =
    body.cadence !== undefined && isCadence(body.cadence)
      ? body.cadence
      : show.cadence;
  const scheduleTime = body.schedule_time !== undefined ? body.schedule_time.toString() : show.schedule_time;
  const timezone = body.timezone !== undefined ? body.timezone.toString() : show.timezone;
  const invalidSchedule = cadence === "manual" ? null : scheduleError(scheduleTime, timezone);
  if (invalidSchedule) {
    return NextResponse.json({ error: invalidSchedule }, { status: 400 });
  }
  const targetMinutes =
    body.target_minutes !== undefined && Number.isFinite(Number(body.target_minutes))
      ? Math.max(1, Math.min(120, Math.round(Number(body.target_minutes))))
      : show.target_minutes;
  const isActive = body.is_active !== undefined ? Boolean(body.is_active) : show.is_active;
  // is_official: owner-side toggle for the NEON-official badge (checked above).
  if (body.is_official !== undefined) {
    await sql`update shows set is_official = ${Boolean(body.is_official)} where id = ${id}`;
  }
  // fact_check_council: owner opt-in that holds auto episodes as drafts until
  // the fact-check council passes them.
  if (body.fact_check_council !== undefined) {
    const on = body.fact_check_council === true;
    if (!on && councilRequired(show)) {
      if (!owner) {
        return NextResponse.json({ error: "News and current-events shows always go through the fact check crew." }, { status: 400 });
      }
    }
    await sql`update shows set fact_check_council = ${on}, fact_check_override = ${!on && councilRequired(show)} where id = ${id}`;
  }
  if (body.fact_check_strict !== undefined) {
    await sql`update shows set fact_check_strict = ${body.fact_check_strict === true} where id = ${id}`;
  }
  // Artwork is written only when the request sets it, so other edits keep
  // working before migration 009 adds the column.
  if (body.image_url !== undefined) {
    const image = parseImageUrl(body.image_url);
    if ("error" in image) return NextResponse.json({ error: image.error }, { status: 400 });
    await sql`update shows set image_url = ${image.value} where id = ${id}`;
  }
  // "Listen on Apple / Spotify" links (migration 0012), written only when set.
  if (body.apple_podcasts_url !== undefined) {
    const link = parseListenLink("apple", body.apple_podcasts_url);
    if ("error" in link) return NextResponse.json({ error: link.error }, { status: 400 });
    await sql`update shows set apple_podcasts_url = ${link.value} where id = ${id}`;
  }
  if (body.spotify_url !== undefined) {
    const link = parseListenLink("spotify", body.spotify_url);
    if ("error" in link) return NextResponse.json({ error: link.error }, { status: 400 });
    await sql`update shows set spotify_url = ${link.value} where id = ${id}`;
  }
  // Genre tags (admin page), validated against the genre bar's slugs.
  if (body.genres !== undefined) {
    const picked = parseGenreTags(body.genres);
    if ("error" in picked) return NextResponse.json({ error: picked.error }, { status: 400 });
    await sql`update shows set genres = ${JSON.stringify(picked.value)} where id = ${id}`;
  }
  // "Made in Muse" marker for the admin schedule (migration 0013).
  if (body.made_with_muse !== undefined) {
    try {
      await sql`update shows set made_with_muse = ${body.made_with_muse === true} where id = ${id}`;
    } catch {
      return NextResponse.json({ error: "The Muse marker needs the site's database update (0013) first." }, { status: 409 });
    }
  }
  const resetSchedule =
    cadence !== show.cadence ||
    scheduleTime !== show.schedule_time ||
    timezone !== show.timezone ||
    (!show.is_active && isActive);

  const firstRun = restartSlot(cadence, scheduleTime, timezone, new Date(), show.air_days, show)?.toISOString() ?? null;
  const rows = (await sql`
    update shows set
      title = ${title},
      description = ${description},
      style_guide = ${styleGuide},
      voice_id = ${voiceId},
      cadence = ${cadence},
      schedule_time = ${scheduleTime},
      timezone = ${timezone},
      target_minutes = ${targetMinutes},
      is_active = ${isActive},
      next_run_at = case
        when ${cadence} = 'manual' then null
        when next_run_at is not null and not ${resetSchedule} then next_run_at
        else ${firstRun}
      end
    where id = ${id}
    returning *
  `) as Show[];

  return NextResponse.json({ show: rows[0] });
}

export async function DELETE(_req: Request, { params }: Params) {
  const { id } = await params;
  // Delete the show row first, in one statement that also reports its episode ids.
  // The cascade takes its runs (queued or in flight), episodes and next_run_at with it,
  // so the scheduler can't start a new run while we clean up audio. A run already in
  // flight notices its episode is gone and removes its own audio (lib/generate.ts).
  // TODO(D4): api_tokens have no per-show scope yet; when they do, revoke those here.
  const [eps, gone] = (await sql.transaction((tx) => [
    tx`select id from episodes where show_id = ${id}`,
    tx`delete from shows where id = ${id} returning id`,
  ])) as [{ id: string }[], { id: string }[]];
  const result = { deleted: gone.length, episode_ids: eps.map((e) => e.id) };
  if (!result.deleted) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  const storage = getStorage();
  for (const episodeId of result.episode_ids) {
    await storage.delete(episodeId);
  }
  return NextResponse.json({ ok: true });
}
