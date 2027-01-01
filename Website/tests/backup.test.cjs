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
  "email_login_codes", "app_connect_codes", "account_codes", "live_channel_viewers",
  // Play counts are analytics that grow with every listen, not data anyone needs restored.
  "episode_plays",
  // Members' own voice keys: one that is deleted has to be gone everywhere.
  "member_voice_keys",
  // The machines' line: members' words, gone again within minutes.
  "machine_jobs",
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

test("nightly cleanup only removes unchanged artwork unused for a full week", async () => {
  const ts = require("typescript");
  const source = readFileSync("worker.ts", "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const worker = {};
  const imports = {
    "./.open-next/worker.js": { default: {} },
    "@cloudflare/containers": { Container: class {} },
    "@sentry/cloudflare": { withSentry: (_, app) => app },
    "./lib/episode-art": require("../lib/episode-art.ts"),
    "./lib/publish-due": {},
    "./lib/dated-cover": {},
  };
  new Function("require", "exports", js)(name => imports[name], worker);
  const day = 86400000;
  const keys = ["a", "b", "c", "d", "e"].map(x => x.repeat(32));
  const [attached, reusable, orphan, changed, reused] = keys;
  const objects = keys.map(key => ({ key: "episode-art/" + key, version: "1", uploaded: new Date(0) }));
  objects.push({ key: "episodes/audio", version: "1", uploaded: new Date(0) });
  const refs = [{ id: "ep", url: "/episode-art/ep?u=" + attached }, { id: null, url: "/art/show?episode=" + reusable }];
  // Pieces of a recording that was never finished go after a week too.
  const pieces = [{ key: "episode-pieces/old/0", uploaded: new Date(19 * day) }, { key: "episode-pieces/new/0", uploaded: new Date(26 * day) }];
  const removed = [];
  const files = new Map();
  const env = {
    DB: { prepare: sql => ({ all: async () => ({ results: sql.includes("union all") ? refs : [] }) }) },
    AUDIO: {
      list: async ({ cursor, prefix }) => prefix === "episode-pieces/" ? { objects: pieces, truncated: false } : cursor ? { objects: objects.slice(2), truncated: false } : { objects: objects.slice(0, 2), cursor: "more", truncated: true },
      delete: async batch => removed.push(...batch),
    },
    BACKUPS: {
      get: async key => files.has(key) ? { json: async () => JSON.parse(files.get(key)) } : null,
      put: async (key, body) => files.set(key, body),
    },
  };
  const run = days => worker.default.scheduled({ cron: "0 4 * * *", scheduledTime: (20 + days) * day }, env, {});
  await run(0);
  await run(6);
  assert.deepEqual(removed, []);
  objects.find(o => o.key.endsWith(changed)).version = "2";
  refs.push({ id: "other", url: "/episode-art/other?u=" + reused });
  await run(7);
  assert.deepEqual(removed, ["episode-art/" + orphan, "episode-pieces/old/0"]);
});
