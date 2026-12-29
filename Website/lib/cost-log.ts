// Logs what each AI call for an episode cost (llm_calls, one row per call).
// Only calls made inside trackCosts() are logged, so chat, previews and other
// work that isn't an episode never touch the table.
import { AsyncLocalStorage } from "node:async_hooks";

type SqlFn = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;

const tracking = new AsyncLocalStorage<{ sql: SqlFn; runId: string | null }>();

export function trackCosts<T>(sql: SqlFn, runId: string | null, work: () => Promise<T>): Promise<T> {
  return tracking.run({ sql, runId }, work);
}

/** For a run whose row is only created once the work has started. */
export function setCostRun(runId: string): void {
  const t = tracking.getStore();
  if (t) t.runId = runId;
}

/** A free model that gave no usable answer, so it shows which ones to drop. */
export async function recordFailure(job: string, model: string, why: string): Promise<void> {
  const t = tracking.getStore();
  console.warn(`[free-models] ${job}: ${model} ${why}`);
  if (!t?.runId) return;
  try {
    await t.sql`insert into llm_calls (run_id, job, model, usd) values (${t.runId}, ${job}, ${`${model} (${why})`}, 0)`;
    await t.sql`update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${t.runId} and status = 'running'`;
  } catch (err) {
    console.warn(`[cost-log] ${job}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** What one episode may ever cost in AI calls, new checks included. Everything
 * is free by default, so this only matters when a paid model is chosen. */
export const MAX_EPISODE_USD = 0.25;

/** Has this episode used up its money? */
export async function overBudget(): Promise<boolean> {
  const t = tracking.getStore();
  if (!t?.runId) return false;
  try {
    const rows = (await t.sql`select coalesce(sum(usd), 0) as usd from llm_calls where run_id = ${t.runId}`) as { usd: number }[];
    return Number(rows[0]?.usd ?? 0) >= MAX_EPISODE_USD;
  } catch (err) {
    console.warn(`[cost-log] budget: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}

/** Never throws: a logging problem must not cost anyone an episode. */
export async function recordCall(job: string, init: RequestInit, res: Response): Promise<void> {
  const t = tracking.getStore();
  if (!t?.runId || !res.ok) return;
  try {
    const { model } = JSON.parse(String(init.body)) as { model: string };
    const { usage } = (await res.clone().json()) as { usage?: { cost?: number } };
    const usd = typeof usage?.cost === "number" ? usage.cost : null;
    await t.sql`insert into llm_calls (run_id, job, model, usd) values (${t.runId}, ${job}, ${model}, ${usd})`;
    // An answer means the run is alive: slow thinking models would otherwise
    // reach the 10-minute limit in lib/reap-runs.ts.
    await t.sql`update runs set heartbeat_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') where id = ${t.runId} and status = 'running'`;
  } catch (err) {
    console.warn(`[cost-log] ${job}: ${err instanceof Error ? err.message : String(err)}`);
  }
}
