import { NextResponse } from "next/server";
import { sql } from "@/lib/db";
import { requireCaller } from "@/lib/require-caller";
import { DEFAULT_SHOW_LIMIT, SHOW_LIMIT_KEY } from "@/lib/limits";
import { liveMemberships, membershipOf } from "@/lib/membership";
import { episodeArtwork } from "@/lib/episode-art";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// The caller's own shows for the app's Create tab: each with its newest
// published episode (to play) and its newest run (to resume a progress view),
// plus how many more shows the free tier allows (null for owners).
export async function GET(req: Request) {
  const caller = await requireCaller(req);
  if (caller instanceof NextResponse) return caller;
  const isOwner = caller.role === "owner" && caller.ownerApproved;
  const shows = (await sql`
    select s.id, s.title, s.description, s.image_url, s.rss_token, s.cadence, s.schedule_time, s.timezone,
      s.next_run_at, s.created_at,
      (select json_object('id', e.id, 'title', e.title, 'published_at', e.published_at, 'audio_url', e.audio_url, 'image_url', e.image_url)
         from episodes e where e.show_id = s.id and e.status = 'published'
         order by e.published_at desc limit 1) as latest_episode,
      (select json_object('id', r.id, 'status', r.status, 'episode_id', r.episode_id, 'error', r.error, 'started_at', r.started_at)
         from runs r where r.show_id = s.id and r.scheduled_for is null
         order by r.started_at desc limit 1) as latest_run
    from shows s
    where s.user_id = ${caller.userId}
    order by s.created_at desc
  `) as Record<string, unknown>[];
  const parse = (v: unknown) => (typeof v === "string" ? JSON.parse(v) : v ?? null);
  // The newest episode carries its own picture only when one was uploaded.
  const latest = (v: unknown) => {
    const ep = parse(v) as { id: string; image_url?: string | null } | null;
    return ep ? { ...ep, image_url: episodeArtwork(ep) } : null;
  };
  const setting = isOwner
    ? []
    : ((await sql`select value from app_settings where key = ${SHOW_LIMIT_KEY}`) as { value: string | null }[]);
  const raw = setting[0]?.value?.trim();
  const memberships = isOwner ? null : await liveMemberships();
  const cap = isOwner ? null : memberships ? memberships.plans[(await membershipOf(sql, caller.userId)).tier].shows : raw && /^\d+$/.test(raw) ? Number(raw) : DEFAULT_SHOW_LIMIT;
  return NextResponse.json(
    {
      shows: shows.map((s) => ({ ...s, latest_episode: latest(s.latest_episode), latest_run: parse(s.latest_run) })),
      show_limit: cap,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
