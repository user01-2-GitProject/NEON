import { sql } from "@/lib/db";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type ScriptReview = "passed" | "pending" | "held";

/**
 * May this run's script be read aloud? jimmy, Dec 22: no audio until the
 * script is correct. "held" is the same rule that keeps an episode a draft
 * (publishIfReady). "pending" means the council hasn't answered yet; after 10
 * minutes without an answer it couldn't finish, and that counts as held.
 * A rewrite adds a newer run to the episode, so an older run's pass no longer
 * covers the script and is held too.
 */
export async function scriptReview(runId: string, db: SqlFn = sql): Promise<ScriptReview> {
  const rows = (await db`
    select case
        when coalesce(r.error, '') like 'Held %' then 'held'
        when exists (select 1 from runs n where n.episode_id = r.episode_id and (n.started_at, n.id) > (r.started_at, r.id)) then 'held'
        -- The crew is still correcting the script (lib/council-runner.ts).
        when s.fact_check_council and r.fact_check->>'correcting' = 1
          and coalesce(r.finished_at, r.started_at) > strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') then 'pending'
        when s.fact_check_council and r.fact_check->'council'->>'verdict' is null then
          case when coalesce(r.finished_at, r.started_at) > strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') then 'pending' else 'held' end
        when s.fact_check_council and r.fact_check->'council'->>'verdict' <> 'pass' then 'held'
        when coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
          and (exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports')) and not exists (select 1 from json_each(s.genres) h where h.value in ('history', 'true-crime'))) then 'held'
        else 'passed' end as review
    from runs r join shows s on s.id = r.show_id where r.id = ${runId}
  `) as { review: ScriptReview }[];
  return rows[0]?.review ?? "held";
}
