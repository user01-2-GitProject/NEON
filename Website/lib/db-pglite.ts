// Dev-only stand-in for the Neon client: an in-process Postgres (PGlite) kept
// in a local folder, so the site can run end-to-end without touching the real
// database. Enabled only when PGLITE_DIR is set and NODE_ENV isn't production.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

type Rows = Record<string, unknown>[];
type Query = { text: string; params: unknown[] };

function toQuery(strings: TemplateStringsArray, values: unknown[]): Query {
  let text = strings[0];
  for (let i = 0; i < values.length; i++) text += `$${i + 1}${strings[i + 1]}`;
  return { text, params: values };
}

export function migrationStatements(root: string): string[] {
  const dbDir = join(root, "db");
  const migrations = readdirSync(join(dbDir, "migrations"))
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => join(dbDir, "migrations", f));
  return [join(dbDir, "schema.sql"), ...migrations].flatMap((file) =>
    readFileSync(file, "utf8")
      .replace(/^\s*--.*$/gm, "")
      .split(/;[ \t]*(?:--[^\n]*)?(?:\n|$)/)
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

export function createPgliteClient(dir: string) {
  const ready = (async () => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { pgcrypto } = await import("@electric-sql/pglite/contrib/pgcrypto");
    const db = await PGlite.create({ dataDir: dir, extensions: { pgcrypto } });
    for (const statement of migrationStatements(process.cwd())) await db.exec(statement);
    return db;
  })();
  // PGlite runs one query at a time; keep callers in order.
  let chain: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const next = chain.then(work);
    chain = next.catch(() => undefined);
    return next;
  };
  const run = (q: Query) => enqueue(async () => (await (await ready).query(q.text, q.params)).rows as Rows);
  const tag = (strings: TemplateStringsArray, ...values: unknown[]) => run(toQuery(strings, values));
  return Object.assign(tag, {
    query: (text: string, params: unknown[] = []) => run({ text, params }),
    transaction: (cb: (tx: (s: TemplateStringsArray, ...v: unknown[]) => Query) => Query[]) => {
      const queries = cb((s, ...v) => toQuery(s, v));
      return enqueue(async () =>
        (await ready).transaction(async (tx) => {
          const out: Rows[] = [];
          for (const q of queries) out.push((await tx.query(q.text, q.params)).rows as Rows);
          return out;
        }),
      );
    },
  });
}
