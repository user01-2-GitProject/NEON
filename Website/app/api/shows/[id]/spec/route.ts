import { NextResponse } from "next/server";
import { moderate } from "@/lib/moderation";
import { councilRequired } from "@/lib/research";
import { auth } from "@/auth";
import { sql } from "@/lib/db";
import { currentCaller } from "@/lib/current-user";
import { restartSlot } from "@/lib/cadence";
import { callerCanManageShow } from "@/lib/show-access";
import { showLengthRefusal } from "@/lib/membership";
import {
  coerceShowSpec,
  duplicateTitleMessage,
  isUniqueViolation,
  parseShowMd,
  showToSpec,
  specEtag,
  specToShowFields,
  toShowMd,
  validateShowSpec,
  MAX_SPEC_BYTES,
} from "@/lib/show-spec";
import type { Pronunciation, Show } from "@/lib/types";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

function filename(title: string): string {
  return (title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "show") + ".md";
}

// Export the show as a canonical show.md (?format=json returns the spec).
export async function GET(req: Request, { params }: Params) {
  const { id } = await params;
  // The full setup is owner workbench data — the export link and the edit
  // form live in owner-only panels, so the read gates the same way.
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller || !(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  const shows = (await sql`select * from shows where id = ${id}`) as Show[];
  if (!shows[0]) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  const prons = (await sql`
    select * from show_pronunciations where show_id = ${id} order by created_at asc, term asc
  `) as Pronunciation[];
  const spec = showToSpec(shows[0], prons);
  // Editors send this back as If-Match so a save from a stale copy is refused.
  const etag = await specEtag(spec);
  if (new URL(req.url).searchParams.get("format") === "json") {
    return NextResponse.json({ spec }, { headers: { "Cache-Control": "no-store", ETag: etag } });
  }
  return new Response(toShowMd(spec), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename(spec.title)}"`,
      "Cache-Control": "no-store",
      ETag: etag,
    },
  });
}

// Replace the show's spec from { markdown } or { spec }: same validation as
// create. Updates the show row and swaps the pronunciation lexicon in one
// statement. Briefings, episodes, rss_token and is_public are untouched.
export async function PUT(req: Request, { params }: Params) {
  const { id } = await params;
  // The show's creator (from the app's show settings) or an owner. Anyone
  // else gets the same 404 as a missing show.
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  if (!(await callerCanManageShow(sql, id, caller))) {
    return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  }
  const raw = await req.text();
  if (raw.length > MAX_SPEC_BYTES * 2) {
    return NextResponse.json({ error: "That's too big to send. Try something smaller." }, { status: 413 });
  }
  let body: { markdown?: unknown; spec?: unknown } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  }
  let spec;
  let errors: string[];
  if (typeof body.markdown === "string") {
    ({ spec, errors } = parseShowMd(body.markdown));
  } else if (body.spec !== undefined) {
    spec = coerceShowSpec(body.spec);
    errors = validateShowSpec(spec);
  } else {
    return NextResponse.json({ error: "Send the show setup as { markdown } or { spec }." }, { status: 400 });
  }
  if (errors.length) return NextResponse.json({ error: errors[0], errors }, { status: 400 });
  const tooLong = await showLengthRefusal(sql, { userId: caller.userId, isOwner: caller.role === "owner" && caller.ownerApproved }, specToShowFields(spec).target_minutes, id);
  if (tooLong) return NextResponse.json({ error: tooLong.error, code: tooLong.code }, { status: tooLong.status });
  // Members' show text is checked before it goes public; owners skip it.
  if (!(caller.role === "owner" && caller.ownerApproved)) {
    const checked = await moderate({ text: JSON.stringify(spec) });
    if (!checked.ok) return NextResponse.json({ error: checked.reason }, { status: 422 });
  }

  const f = specToShowFields(spec);
  const prons = spec.pronunciations.map((p) => ({ term: p.term, say_as: p.say_as, match_mode: p.match }));

  // The website editor and the app's show settings edit the same show. An
  // editor that loaded the setup sends its ETag back as If-Match; if the show
  // changed since (saved from the other device), refuse rather than undo it.
  const ifMatch = req.headers.get("if-match")?.replace(/^W\//, "") ?? null;
  if (ifMatch) {
    const current = (await sql`select * from shows where id = ${id}`) as Show[];
    if (!current[0]) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
    const currentProns = (await sql`
      select * from show_pronunciations where show_id = ${id} order by created_at asc, term asc
    `) as Pronunciation[];
    const currentSpec = showToSpec(current[0], currentProns);
    const currentEtag = await specEtag(currentSpec);
    if (currentEtag !== ifMatch) {
      // There is no lock: this only means the show was saved after the editor
      // loaded it. The saved setup and its new ETag go back so the editor can
      // keep both changes, or let the person choose where they clash.
      return NextResponse.json(
        {
          error: "This show was saved somewhere else (the mobile app, another tab or another browser) after you opened it. Reload to see the latest, then make your change again.",
          conflict: true,
          spec: currentSpec,
          etag: currentEtag,
        },
        { status: 412, headers: { ETag: currentEtag } },
      );
    }
  }

  // Renaming onto another of the same person's shows would make two shows
  // with one name; the create route refuses that too.
  const clash = (await sql`
    select id, title from shows
    where id <> ${id}
      and user_id = (select user_id from shows where id = ${id})
      and lower(trim(title)) = lower(trim(${f.title}))
    limit 1
  `) as { id: string; title: string }[];
  if (clash[0]) {
    return NextResponse.json({ error: duplicateTitleMessage(clash[0].title), duplicate: true, show: clash[0] }, { status: 409 });
  }

  const [previous] = (await sql`select cadence, next_run_at, timezone from shows where id = ${id}`) as {
    cadence: string; next_run_at: string | null; timezone: string;
  }[];
  const firstRun = restartSlot(f.cadence, f.schedule_time, f.timezone, new Date(), f.air_days, previous)?.toISOString() ?? null;
  let rows: Show[];
  try {
    rows = (await sql`
      update shows set
        title = ${f.title},
        description = ${f.description},
        style_guide = ${f.style_guide},
        voice_id = ${f.voice_id},
        hosts = ${JSON.stringify(f.hosts)},
        genres = ${JSON.stringify(f.genres)},
        fact_check_council = fact_check_council or (${councilRequired(f)} and not fact_check_override),
        narration_mode = ${f.narration_mode},
        cadence = ${f.cadence},
        schedule_time = ${f.schedule_time},
        timezone = ${f.timezone},
        target_minutes = ${f.target_minutes},
        image_url = case
          when ${f.image_url} is null and image_url like '/art/%' then image_url
          else ${f.image_url}
        end,
        video_url = ${f.video_url},
        air_days = ${f.air_days},
        next_run_at = case
          when ${f.cadence} = 'manual' then null
          when next_run_at is not null and cadence = ${f.cadence}
               and schedule_time = ${f.schedule_time} and timezone = ${f.timezone}
               and air_days is ${f.air_days} then next_run_at
          when not is_active then next_run_at
          else ${firstRun}
        end
      where id = ${id}
      returning *
  `) as Show[];
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    return NextResponse.json({ error: duplicateTitleMessage(f.title), duplicate: true }, { status: 409 });
  }
  if (rows[0]) {
    await sql.transaction((tx) => [
      tx`delete from show_pronunciations where show_id = ${id}`,
      tx`
        insert into show_pronunciations (show_id, term, say_as, match_mode)
        select ${id}, value ->> 'term', value ->> 'say_as', value ->> 'match_mode' from json_each(${prons})
      `,
    ]);
  }
  if (!rows[0]) return NextResponse.json({ error: "We couldn't find that show." }, { status: 404 });
  // The new ETag, so an editor that stays open can keep saving.
  return NextResponse.json({ show: rows[0] }, { headers: { ETag: await specEtag(showToSpec(rows[0], prons)) } });
}
