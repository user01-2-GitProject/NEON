// Local stand-in for D1: node:sqlite on a file (or ":memory:"), with the D1
// migrations in db/d1 applied on first open. Used by dev, scripts and tests;
// never in production (Workers use the D1 binding).
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fromRow, type Query, type Row } from "./db";

export function d1Migrations(root = process.cwd()): string[] {
  const dir = join(root, "db", "d1");
  return readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => readFileSync(join(dir, f), "utf8"));
}

export function createSqliteClient(path: string, root = process.cwd()) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require("node:sqlite") as typeof import("node:sqlite");
  const db = new DatabaseSync(path);
  db.exec("PRAGMA foreign_keys = ON");
  const has = db.prepare("select 1 from sqlite_master where type = 'table' and name = 'users'").get();
  if (!has) for (const m of d1Migrations(root)) db.exec(m);
  const run = (q: Query): Row[] => {
    const rows = db.prepare(q.text).all(...(q.params as never[])) as Row[];
    return rows.map((r) => fromRow({ ...r }));
  };
  return {
    async all(q: Query) {
      return run(q);
    },
    async batch(qs: Query[]) {
      db.exec("BEGIN");
      try {
        const out = qs.map(run);
        db.exec("COMMIT");
        return out;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
}
