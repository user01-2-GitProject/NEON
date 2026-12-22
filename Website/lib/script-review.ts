import { sql } from "@/lib/db";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

export type ScriptReview = "passed" | "pending" | "held";

/**
 * May this run's script be read aloud? jimmy, Dec 22: no audio until the
 * script is correct. "held" is the same rule that keeps an episode a draft
 * (publishIfReady). "pending" means the council hasn't answered yet; after 10
 * minutes without an answer it couldn't finish, and that counts as held.
 */
export async function scriptReview(runId: string, db: SqlFn = sql): Promise<ScriptReview> {
  const rows = (await db`
    select case
        when coalesce(r.error, '') like 'Held %' then 'held'
        when s.fact_check_council and r.fact_check->'council'->>'verdict' is null then
          case when coalesce(r.finished_at, r.started_at) > strftime('%Y-%m-%dT%H:%M:%fZ','now','-10 minutes') then 'pending' else 'held' end
        when s.fact_check_council and r.fact_check->'council'->>'verdict' <> 'pass' then 'held'
        when coalesce(r.fact_check->'grade'->>'score', '') <> 'A'
          and exists (select 1 from json_each(s.genres) g where g.value in ('news', 'sports')) then 'held'
        else 'passed' end as review
    from runs r join shows s on s.id = r.show_id where r.id = ${runId}
  `) as { review: ScriptReview }[];
  return rows[0]?.review ?? "held";
}
