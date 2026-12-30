// An episode whose fact check failed, or broke off with no answer, used to stay
// a draft and its slot stayed empty ("missing entirely is not a functioning
// system", Jimmy, Dec 29, 2026). The checks are free now, so the hourly job
// checks the same script again: it fixes what's flagged, cuts what it can't
// fix, and the rest is read aloud and goes out. The script and its look-ups are
// never paid for or made again.
import { sql } from "@/lib/db";
import { runCrewForEpisode } from "@/lib/council-runner";
import { scriptReview } from "@/lib/script-review";
import { startAudio } from "@/lib/start-audio";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

/** News this late is old: the show's next episode takes over. */
const LATE_HOURS = 3;
/** Each new check adds ten, so the tries it took to write the script (up to
 * five, the ones digit) don't use them up. This allows two. */
export const RECHECK_STEP = 10;
const MAX_COUNT = 2 * RECHECK_STEP;
/** A check that started longer ago than this has ended or broken off. */
const QUIET_MINUTES = 20;
const LAST_ROUND_MS = 8 * 60_000;

interface Held { run_id: string; episode_id: string }

/** Drafts the checks stopped whose slot can still be filled. One that was held
 * for another reason (no facts, a wrong date, the reviewer) stays held. */
async function heldEpisodes(db: SqlFn): Promise<Held[]> {
  const rows = (await db`
    select r.id as run_id, e.id as episode_id
    from episodes e
    join shows s on s.id = e.show_id
    join runs r on r.id = (select id from runs where episode_id = e.id order by started_at desc, id desc limit 1)
    where e.status = 'draft' and e.audio_url is null and length(trim(coalesce(e.script, ''))) > 0
      and e.scheduled_for > strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${LATE_HOURS} hours`})
      and s.is_active = true and s.fact_check_council = true and coalesce(s.narration_mode, 'auto') <> 'external'
      and r.status = 'done' and r.attempt_count < ${MAX_COUNT}
      and coalesce(r.error, '') not like 'Held %'
      -- Not when someone made another one for this slot meanwhile.
      and not exists (select 1 from episodes o where o.show_id = e.show_id and o.id <> e.id
        and (o.scheduled_for = e.scheduled_for or o.created_at > e.created_at) and o.status in ('scheduled', 'published'))
      and max(r.started_at, coalesce(r.heartbeat_at, ''), coalesce(r.finished_at, '')) < strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${QUIET_MINUTES} minutes`})
    order by e.scheduled_for
    limit 4
  `) as Held[];
  const held: Held[] = [];
  for (const row of rows) if (await scriptReview(row.run_id, db) === "held") held.push(row);
  return held;
}

export async function recheckHeld(
  db: SqlFn = sql,
  check: typeof runCrewForEpisode = runCrewForEpisode,
  read: typeof startAudio = startAudio,
): Promise<number> {
  const held = await heldEpisodes(db);
  const done = await Promise.allSettled(held.map(async ({ run_id, episode_id }) => {
    // One job at a time may take it.
    const mine = (await db`
      update runs set attempt_count = attempt_count + ${RECHECK_STEP}, heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
      where id = ${run_id} and attempt_count < ${MAX_COUNT}
        and coalesce(heartbeat_at, started_at) < strftime('%Y-%m-%dT%H:%M:%fZ','now',${`-${QUIET_MINUTES} minutes`})
      returning id
    `) as { id: string }[];
    if (!mine[0]) return false;
    const outcome = await check(db, episode_id, null, { correct: true, lastRoundBy: Date.now() + LAST_ROUND_MS });
    if (!outcome.ok) console.warn(`[recheck] ${episode_id}: ${outcome.reason}`);
    if (await scriptReview(run_id, db) !== "passed") return false;
    return read(episode_id, run_id);
  }));
  for (const r of done) if (r.status === "rejected") console.error(`[recheck] ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
  return done.filter((r) => r.status === "fulfilled" && r.value).length;
}
