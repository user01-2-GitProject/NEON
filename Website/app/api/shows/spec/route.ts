import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { firstSlot } from "@/lib/cadence";
import { currentUserId } from "@/lib/me";
import { coerceShowSpec, parseShowMd, specToShowFields, validateShowSpec, MAX_SPEC_BYTES } from "@/lib/show-spec";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";

// Create a show from the canonical spec: either { markdown: "<show.md>" } (the
// file door) or { spec: {...} } (the form door). Both go through the same
// validator and produce the same row, style guide and pronunciation lexicon.
export async function POST(req: Request) {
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
  if (errors.length) {
    return NextResponse.json({ error: errors[0], errors }, { status: 400 });
  }

  const f = specToShowFields(spec);
  const firstRun = firstSlot(f.cadence, f.schedule_time, f.timezone, new Date(), f.air_days)?.toISOString() ?? null;
  const userId = await currentUserId(req);
  const prons = spec.pronunciations.map((p) => ({ term: p.term, say_as: p.say_as, match_mode: p.match }));
  const id = crypto.randomUUID();

  // One batch, so the show and its lexicon land together or not at all.
  const [rows] = (await sql.transaction((tx) => [
    tx`
      insert into shows
        (id, user_id, title, description, style_guide, voice_id, hosts, narration_mode, cadence,
         schedule_time, timezone, target_minutes, image_url, air_days, next_run_at)
      values
        (${id}, ${userId}, ${f.title}, ${f.description}, ${f.style_guide}, ${f.voice_id}, ${JSON.stringify(f.hosts)},
         ${f.narration_mode}, ${f.cadence}, ${f.schedule_time}, ${f.timezone},
         ${f.target_minutes}, ${f.image_url}, ${f.air_days},
         ${firstRun})
      returning *
    `,
    tx`
      insert into show_pronunciations (show_id, term, say_as, match_mode)
      select ${id}, value ->> 'term', value ->> 'say_as', value ->> 'match_mode' from json_each(${prons})
    `,
  ])) as [Show[], unknown[]];

  return NextResponse.json({ show: rows[0] }, { status: 201 });
}
