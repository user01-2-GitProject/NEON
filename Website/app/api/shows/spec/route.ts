import { NextResponse } from "next/server";
import { moderate } from "@/lib/moderation";
import { councilRequired } from "@/lib/research";
import { sql } from "@/lib/db";
import { firstSlot } from "@/lib/cadence";
import { currentCaller } from "@/lib/current-user";
import { auth } from "@/auth";
import { checkShowCreation } from "@/lib/limits";
import { showLengthRefusal } from "@/lib/membership";
import {
  coerceShowSpec,
  duplicateTitleMessage,
  isUniqueViolation,
  parseShowMd,
  specToShowFields,
  validateShowSpec,
  MAX_SPEC_BYTES,
} from "@/lib/show-spec";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// Create a show from the canonical spec: either { markdown: "<show.md>" } (the
// file door) or { spec: {...} } (the form door). Both go through the same
// validator and produce the same row, style guide and pronunciation lexicon.
export async function POST(req: Request) {
  // Any signed-in user may create a show (the in-app creator); non-owners are
  // held to the free-tier show cap.
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
  const allowed = await checkShowCreation(sql, { userId: caller.userId, isOwner: caller.role === "owner" && caller.ownerApproved });
  if (!allowed.allowed) return NextResponse.json({ error: allowed.reason, code: allowed.limit }, { status: 403 });

  const raw = await req.text();
  if (raw.length > MAX_SPEC_BYTES * 2) {
    return NextResponse.json({ error: "That's too big to send. Try something smaller." }, { status: 413 });
  }
  let body: { markdown?: unknown; spec?: unknown; id?: unknown } = {};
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
  if (errors.length) {
    return NextResponse.json({ error: errors[0], errors }, { status: 400 });
  }
  const tooLong = await showLengthRefusal(sql, { userId: caller.userId, isOwner: caller.role === "owner" && caller.ownerApproved }, specToShowFields(spec).target_minutes);
  if (tooLong) return NextResponse.json({ error: tooLong.error, code: tooLong.code }, { status: tooLong.status });
  // Members' show text is checked before it goes public; owners skip it.
  if (!(caller.role === "owner" && caller.ownerApproved)) {
    const checked = await moderate({ text: JSON.stringify(spec) });
    if (!checked.ok) return NextResponse.json({ error: checked.reason }, { status: 422 });
  }

  const f = specToShowFields(spec);
  const factCheck = ["news", "history", "tech", "technology"].includes(spec.category.trim().toLowerCase()) || councilRequired(f);
  const firstRun = firstSlot(f.cadence, f.schedule_time, f.timezone, new Date(), f.air_days)?.toISOString() ?? null;
  const userId = caller.userId;
  const prons = spec.pronunciations.map((p) => ({ term: p.term, say_as: p.say_as, match_mode: p.match }));
  // The four questions pick the new show's id up front, so asking twice can't make two.
  const id = typeof body.id === "string" && UUID.test(body.id) ? body.id.toLowerCase() : crypto.randomUUID();

  // The app and the website both create through here, so one person's show
  // can only exist once: a double tap, a retry after a dropped connection, or
  // making the same show on the phone and then on the website all land on the
  // show that's already there instead of making a second copy.
  const sameTitle = () => sql`
    select id, title from shows
    where user_id = ${userId} and lower(trim(title)) = lower(trim(${f.title}))
    limit 1
  ` as Promise<{ id: string; title: string }[]>;
  const duplicate = (show: { id: string; title: string }) =>
    NextResponse.json({ error: duplicateTitleMessage(show.title), duplicate: true, show }, { status: 409 });
  const existing = await sameTitle();
  if (existing[0]) return duplicate(existing[0]);

  // One batch, so the show and its lexicon land together or not at all.
  let rows: Show[];
  try {
    [rows] = (await sql.transaction((tx) => [
      tx`
        insert into shows
          (id, user_id, title, description, style_guide, voice_id, hosts, genres, narration_mode, cadence,
           schedule_time, timezone, target_minutes, image_url, air_days, next_run_at, fact_check_council)
        values
          (${id}, ${userId}, ${f.title}, ${f.description}, ${f.style_guide}, ${f.voice_id}, ${JSON.stringify(f.hosts)}, ${JSON.stringify(f.genres)},
           ${f.narration_mode}, ${f.cadence}, ${f.schedule_time}, ${f.timezone},
           ${f.target_minutes}, ${f.image_url}, ${f.air_days},
           ${firstRun}, ${factCheck})
        returning *
      `,
      tx`
        insert into show_pronunciations (show_id, term, say_as, match_mode)
        select ${id}, value ->> 'term', value ->> 'say_as', value ->> 'match_mode' from json_each(${prons})
      `,
    ])) as [Show[], unknown[]];
  } catch (err) {
    // Two identical requests at the same moment: the per-user title index
    // (db/d1/0004) lets only one in. Answer the loser like any duplicate.
    if (!isUniqueViolation(err)) throw err;
    const winner = await sameTitle();
    if (!winner[0]) throw err;
    return duplicate(winner[0]);
  }

  return NextResponse.json({ show: rows[0] }, { status: 201 });
}
