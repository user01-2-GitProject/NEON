// Send the filled-in lines of ../SECRETS.env to Vercel (production) as
// hidden Secrets, replacing older values. Blank lines are skipped.
// Usage (from Website/, linked to the neon-website project): npm run secrets:push
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const vault = fileURLToPath(new URL("../../SECRETS.env", import.meta.url));

export function parseVault(text: string): [string, string][] {
  const out: [string, string][] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^([A-Z][A-Z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    const value = m[2].replace(/^(["'])(.*)\1$/, "$2").trim();
    if (value) out.push([m[1], value]);
  }
  return out;
}

if (!existsSync(vault)) {
  console.error(`No vault at ${vault}`);
  process.exit(1);
}
const entries = parseVault(readFileSync(vault, "utf8"));
if (entries.length === 0) {
  console.log("SECRETS.env has no filled-in values yet. Nothing sent.");
  process.exit(0);
}
let failed = 0;
for (const [name, value] of entries) {
  const res = spawnSync("npx", ["-y", "vercel@68.5.0", "env", "add", name, "--environment", "production", "--sensitive", "--force", "--yes"], {
    input: value,
    encoding: "utf8",
  });
  const ok = res.status === 0;
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `: ${(res.stderr || res.stdout).trim().split("\n").pop()}`}`);
}
console.log(failed ? `${failed} failed.` : "Done. Redeploy (or merge) for the live site to use them.");
process.exit(failed ? 1 : 0);
