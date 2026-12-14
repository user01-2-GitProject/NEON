import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { sanitizeError } from "@/lib/errors";
import { friendlyVoiceError } from "@/lib/generate";
import { applyPronunciations } from "@/lib/pronounce";
import { getStorage } from "@/lib/storage";
import { synthesize } from "@/lib/tts";
import type { Pronunciation } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;

type Params = { params: Promise<{ id: string }> };

// "Make audio": voice an episode that has a script but no audio yet (for
// example when the voice step failed during generation). With {"redo": true}
// it replaces existing audio, e.g. after the show's voice was changed.
// Owner-only, like every non-GET /api route (middleware). Publishes, as auto
// narration does, unless the show uses the fact-check council and it has not
// passed this episode (the owner can still publish by hand).
export async function POST(req: Request, { params }: Params) {
  const { id } = await params;
  const body = (await req.json().catch(() => ({}))) as { redo?: unknown };
  const redo = body?.redo === true;
  const rows = (await sql`
    select e.id, e.show_id, e.script, e.audio_url, s.voice_id, s.hosts, s.user_id,
      coalesce((
        select (coalesce(r.error, '') like 'Held as a draft:%'
          or (s.fact_check_council and coalesce(r.fact_check->'council'->>'verdict', '') <> 'pass'))
        from runs r where r.episode_id = e.id order by r.started_at desc, r.id desc limit 1
      ), s.fact_check_council) as hold_for_council
    from episodes e join shows s on s.id = e.show_id
    where e.id = ${id}
  `) as { id: string; show_id: string; script: string | null; audio_url: string | null; voice_id: string | null; hosts: { name: string; voice: string }[] | null; user_id: string | null; hold_for_council: boolean }[];
  const ep = rows[0];
  if (!ep) return NextResponse.json({ error: "We couldn't find that episode." }, { status: 404 });
  if (ep.audio_url && !redo) return NextResponse.json({ error: "This episode already has audio" }, { status: 409 });
  if (!ep.script?.trim()) return NextResponse.json({ error: "This episode has no script to read" }, { status: 400 });

  const pronunciations = (await sql`
    select * from show_pronunciations where show_id = ${ep.show_id} order by created_at asc
  `) as Pronunciation[];

  let tts: Awaited<ReturnType<typeof synthesize>>;
  try {
    tts = await synthesize(applyPronunciations(ep.script, pronunciations), ep.voice_id, ep.hosts, { userId: ep.user_id, showId: ep.show_id });
  } catch (err) {
    // Friendly JSON error, so the client surfaces it without a Sentry
    // capture (readJson only reports non-JSON responses) — report here so
    // a TTS outage is visible in Sentry, not just the server log.
    sanitizeError(err, "episode narrate");
    return NextResponse.json({ error: friendlyVoiceError(err) }, { status: 502 });
  }

  const storage = getStorage();
  await storage.put(id, tts.audio, tts.contentType);
  const updated = (await sql`
    update episodes set
      audio_url = ${storage.url(id)}, byte_size = ${tts.audio.length},
      audio_content_type = ${tts.contentType},
      status = case when ${ep.hold_for_council} or status = 'published' then status
        when scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then 'scheduled'
        else 'published' end,
      published_at = case when ${ep.hold_for_council} then published_at
        when status <> 'published' and scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now') then null
        else strftime('%Y-%m-%dT%H:%M:%fZ','now') end
    where id = ${id} and (${redo} or audio_url is null)
    returning *
  `) as unknown[];
  return NextResponse.json({ episode: updated[0] ?? null }, { status: 200 });
}
