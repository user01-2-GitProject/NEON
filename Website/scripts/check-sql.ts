// Compiles every SQL tagged template in the app against the D1 schema
// (node:sqlite), so dialect mistakes fail here instead of in production.
// Usage: node --import tsx scripts/check-sql.ts [files...]
import ts from "typescript";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { d1Migrations } from "../lib/db-sqlite";

const TAGS = new Set(["sql", "db", "tx", "q", "defaultSql"]);
const root = process.cwd();
const db = new DatabaseSync(":memory:");
for (const m of d1Migrations(root)) db.exec(m);

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f) && !f.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

const files = process.argv.slice(2).length ? process.argv.slice(2) : [...walk(join(root, "lib")), ...walk(join(root, "app")), join(root, "scripts/seed-example-shows.ts"), join(root, "middleware.ts"), join(root, "auth.ts")];
let bad = 0, ok = 0;
for (const file of files) {
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const visit = (n: ts.Node) => {
    if (ts.isTaggedTemplateExpression(n)) {
      const tag = n.tag.getText(src).replace(/^.*\./, "").replace(/\(\)$/, "");
      if (TAGS.has(tag) || /getSql\(\)$/.test(n.tag.getText(src))) {
        const t = n.template;
        const text = ts.isNoSubstitutionTemplateLiteral(t)
          ? t.text
          : t.head.text + t.templateSpans.map((s, i) => `?${i + 1}` + s.literal.text).join("");
        try { db.prepare(text); ok++; }
        catch (e) {
          bad++;
          const { line } = src.getLineAndCharacterOfPosition(n.getStart());
          console.log(`${file.replace(root + "/", "")}:${line + 1}  ${(e as Error).message}`);
        }
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(src);
}
console.log(`\n${ok} ok, ${bad} failing`);
process.exit(bad ? 1 : 0);
