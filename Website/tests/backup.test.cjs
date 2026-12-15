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
});

// Binary blobs (audio, art, avatars) are left out: they're large and the
// audio is also in R2. Short-lived rows (sign-in codes, viewer pings) expire
// within minutes, so a nightly copy of them is useless.
const NOT_BACKED_UP = new Set([
  "episode_audio", "episode_audio_chunks", "live_turn_audio", "show_artwork", "user_avatars",
  "email_login_codes", "app_connect_codes", "live_channel_viewers",
  // Play counts are analytics that grow with every listen, not data anyone needs restored.
  "episode_plays",
]);

test("every other table in db/d1 is in the nightly backup", () => {
  const { readdirSync } = require("node:fs");
  const migrations = readdirSync("db/d1").filter((f) => f.endsWith(".sql")).map((f) => readFileSync(`db/d1/${f}`, "utf8")).join("\n");
  const tables = [...migrations.matchAll(/create table (?:if not exists )?([a-z_]+)/gi)].map((m) => m[1]);
  const list = readFileSync("worker.ts", "utf8").match(/const TABLES = \[([\s\S]*?)\];/)[1];
  const backedUp = new Set([...list.matchAll(/"([a-z_]+)"/g)].map((m) => m[1]));
  for (const t of tables) {
    if (NOT_BACKED_UP.has(t)) continue;
    assert.ok(backedUp.has(t), `${t} is missing from TABLES in worker.ts (or add it to NOT_BACKED_UP with a reason)`);
  }
  for (const t of backedUp) assert.ok(tables.includes(t), `${t} is in the backup but no migration creates it`);
});
