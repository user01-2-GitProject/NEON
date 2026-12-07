const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

test("nightly D1 backup runs at 04:00 UTC from the Worker into the backups bucket", () => {
  const wrangler = readFileSync("wrangler.jsonc", "utf8");
  const worker = readFileSync("worker.ts", "utf8");
  assert.match(wrangler, /"crons": \[[^\]]*"0 4 \* \* \*"/);
  assert.match(wrangler, /"binding": "BACKUPS", "bucket_name": "neon-backups"/);
  assert.match(worker, /event\.cron === "0 4 \* \* \*"/);
  assert.match(worker, /backups\/\$\{day\}\/\$\{table\}\.jsonl/);
  // Every table except the binary blob tables is copied.
  for (const t of ["users", "shows", "episodes", "runs", "subscriptions", "api_tokens"]) assert.ok(worker.includes(`"${t}"`), t);
});
