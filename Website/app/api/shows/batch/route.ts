import { NextResponse } from "next/server";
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
  parseShowMd,
  specToShowFields,
  validateShowSpec,
  MAX_SPEC_BYTES,
} from "@/lib/show-spec";
import type { Show } from "@/lib/types";

export const runtime = "nodejs";

const MAX_BATCH = 10;

interface BatchItem {
  markdown?: unknown;
  spec?: unknown;
}

interface BatchResult {
  index: number;
  show?: Show;
  error?: string;
}

// Create multiple shows in one request. Each item in the array is processed
// independently so one failure doesn't block the others. Returns results in
// the same order as the input, each with either a show or an error.
export async function POST(req: Request) {
  const caller = await currentCaller({ session: await auth(), authHeader: req.headers.get("authorization"), db: sql });
  if (!caller) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });

  const raw = await req.text();
  if (raw.length > MAX_SPEC_BYTES * MAX_BATCH * 2) {
    return NextResponse.json({ error: "That's too big to send. Try something smaller." }, { status: 413 });
  }
  let body: { shows?: unknown } = {};
  try {
    body = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "That request didn't come through right. Try again." }, { status: 400 });
  }

  if (!Array.isArray(body.shows)) {
    return NextResponse.json({ error: "Send { shows: [...] } with an array of show specs." }, { status: 400 });
  }
  if (body.shows.length > MAX_BATCH) {
    return NextResponse.json({ error: `You can create up to ${MAX_BATCH} shows at once.` }, { status: 400 });
  }
  if (body.shows.length === 0) {
    return NextResponse.json({ error: "Send at least one show." }, { status: 400 });
  }

  const items = body.shows as BatchItem[];

  // Process all shows in parallel for speed.
  const promises = items.map(async (item, index): Promise<BatchResult> => {
    try {
      const allowed = await checkShowCreation(sql, {
        userId: caller.userId,
        isOwner: caller.role === "owner" && caller.ownerApproved,
      }, index);
      if (!allowed.allowed) return { index, error: allowed.reason };

      let spec;
      let errors: string[];
      if (typeof item.markdown === "string") {
        ({ spec, errors } = parseShowMd(item.markdown));
      } else if (item.spec !== undefined) {
        spec = coerceShowSpec(item.spec);
        errors = validateShowSpec(spec);
      } else {
        return { index, error: "Send the show setup as { markdown } or { spec }." };
      }
      if (errors.length) return { index, error: errors[0] };
      const tooLong = await showLengthRefusal(sql, { userId: caller.userId, isOwner: caller.role === "owner" && caller.ownerApproved }, specToShowFields(spec).target_minutes);
      if (tooLong) return { index, error: tooLong.error };

      const f = specToShowFields(spec);
      const factCheck = ["news", "history", "tech", "technology"].includes(spec.category.trim().toLowerCase()) || councilRequired(f);
      const firstRun = firstSlot(f.cadence, f.schedule_time, f.timezone, new Date(), f.air_days)?.toISOString() ?? null;
      const userId = caller.userId;
      const prons = spec.pronunciations.map((p) => ({ term: p.term, say_as: p.say_as, match_mode: p.match }));
      const id = crypto.randomUUID();

      const existing = (await sql`
        select id, title from shows
        where user_id = ${userId} and lower(trim(title)) = lower(trim(${f.title}))
        limit 1
      `) as { id: string; title: string }[];
      if (existing[0]) {
        return { index, error: duplicateTitleMessage(existing[0].title) };
      }

      const [rows] = (await sql.transaction((tx) => [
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

      return { index, show: rows[0] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("UNIQUE constraint")) {
        return { index, error: "A show with that name already exists." };
      }
      return { index, error: "Something went wrong creating this show. Try again." };
    }
  });

  const settled = await Promise.all(promises);
  const created = settled.filter((r) => r.show).length;
  const failed = settled.filter((r) => r.error).length;

  return NextResponse.json({
    results: settled.sort((a, b) => a.index - b.index),
    created,
    failed,
  }, { status: failed === settled.length ? 400 : 201 });
}
