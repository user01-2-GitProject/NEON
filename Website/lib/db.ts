// One tagged-template SQL client for the whole app, backed by Cloudflare D1
// (SQLite). Callers keep writing sql`select ... where id = ${id}`.
//
// Backends:
// - Workers: the D1 binding `DB` (wrangler.jsonc), read per request through
//   OpenNext's getCloudflareContext().
// - Local dev, scripts and tests: node:sqlite on the file in SQLITE_PATH
//   (":memory:" works), with db/d1/*.sql applied on first use.
//
// SQLite has no boolean or json types, so values are converted at the edge:
// booleans and Dates go in as 0/1 and ISO text, objects as JSON; known JSON
// and boolean columns come back as objects and true/false, so callers see the
// same shapes the Postgres driver gave them.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;
export type Query = { text: string; params: unknown[] };
type Tag = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>;
export type Sql = Tag & {
  query: (text: string, params?: unknown[]) => Promise<Row[]>;
  transaction: (cb: (tx: (strings: TemplateStringsArray, ...values: unknown[]) => Query) => Query[]) => Promise<Row[][]>;
};

interface Driver {
  all(q: Query): Promise<Row[]>;
  batch(qs: Query[]): Promise<Row[][]>;
}

const JSON_COLUMNS = new Set(["hosts", "fact_check", "script_qa", "air_days", "council"]);
const BOOL_COLUMNS = new Set([
  "owner_approved", "is_subscriber", "is_public", "is_active", "fact_check_council", "is_official",
  "is_channel", "muted", "removed", "dropped", "hidden", "enabled",
  // computed in queries
  "away", "following", "cooling_down", "slow_lane", "in_genre", "is_guest", "show_is_official", "exists",
]);

export function toQuery(strings: TemplateStringsArray, values: unknown[]): Query {
  let text = strings[0];
  for (let i = 0; i < values.length; i++) text += `?${i + 1}${strings[i + 1]}`;
  return { text, params: values.map(toParam) };
}

export function toParam(v: unknown): unknown {
  if (v === undefined || v === null) return null;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (v instanceof Date) return v.toISOString();
  if (v instanceof Uint8Array || v instanceof ArrayBuffer) return v;
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "bigint") return Number(v);
  return v;
}

export function fromRow(row: Row): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) {
    if (JSON_COLUMNS.has(k) && typeof v === "string") {
      try { out[k] = JSON.parse(v); } catch { out[k] = v; }
    } else if (BOOL_COLUMNS.has(k) && typeof v === "number") {
      out[k] = v !== 0;
    } else {
      out[k] = v;
    }
  }
  return out;
}

type D1Like = {
  prepare(text: string): { bind(...p: unknown[]): { all(): Promise<{ results: Row[] }> } };
  batch(stmts: unknown[]): Promise<{ results: Row[] }[]>;
};

function d1Driver(db: D1Like): Driver {
  const stmt = (q: Query) => db.prepare(q.text).bind(...q.params);
  return {
    async all(q) {
      return (await stmt(q).all()).results.map(fromRow);
    },
    async batch(qs) {
      const res = await db.batch(qs.map(stmt));
      return res.map((r) => r.results.map(fromRow));
    },
  };
}

function nodeDriver(path: string): Driver {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createSqliteClient } = require("./db-sqlite") as typeof import("./db-sqlite");
  return createSqliteClient(path);
}

let override: Driver | null = null;
let local: Driver | null = null;

async function driver(): Promise<Driver> {
  if (override) return override;
  const path = process.env.SQLITE_PATH;
  if (path && process.env.NODE_ENV !== "production") return (local ??= nodeDriver(path));
  const { getCloudflareContext } = await import("@opennextjs/cloudflare");
  const { env } = await getCloudflareContext({ async: true });
  const db = (env as unknown as { DB?: D1Like }).DB;
  if (!db) throw new Error("D1 binding DB is not configured");
  return d1Driver(db);
}

/** For scripts and tests: route every query through the given driver. */
export function useDriver(d: Driver | null) {
  override = d;
}
export { d1Driver };

function makeSql(): Sql {
  const tag = (async (strings: TemplateStringsArray, ...values: unknown[]) =>
    (await driver()).all(toQuery(strings, values))) as Sql;
  tag.query = async (text, params = []) => (await driver()).all({ text, params: params.map(toParam) });
  tag.transaction = async (cb) => (await driver()).batch(cb((s, ...v) => toQuery(s, v)));
  return tag;
}

const client = makeSql();
export function getSql(): Sql {
  return client;
}
export const sql: Sql = client;
