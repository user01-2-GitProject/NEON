const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");
const { pickOpenRouterKey } = require("../lib/openrouter-key.ts");

// Dummy values only; never a real key.
const MAIN = "sk-or-main-aaaaaaaaaaaaaaaa1111";
const BACKUP = "sk-or-backup-bbbbbbbbbbbbbb2222";
const MAIN_ENV = "sk-or-mainenv-cccccccccccc3333";
const BACKUP_ENV = "sk-or-backupenv-dddddddddd4444";

test("the main key is used by default and the backup never is", () => {
  const pick = pickOpenRouterKey({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP }, {});
  assert.equal(pick.slot, "primary");
  assert.equal(pick.apiKey, MAIN);
});

test("no automatic failover: a missing main key does not fall over to the backup", () => {
  const pick = pickOpenRouterKey({ openrouter_api_key_backup: BACKUP }, { OPENROUTER_API_KEY_BACKUP: BACKUP_ENV });
  assert.equal(pick.slot, "primary");
  assert.equal(pick.apiKey, null);
});

test("only the switch moves to the backup, and a missing backup never falls back to main", () => {
  const swapped = pickOpenRouterKey(
    { openrouter_key_slot: "backup", openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP },
    { OPENROUTER_API_KEY: MAIN_ENV },
  );
  assert.equal(swapped.apiKey, BACKUP);
  const empty = pickOpenRouterKey({ openrouter_key_slot: "backup", openrouter_api_key: MAIN }, { OPENROUTER_API_KEY: MAIN_ENV });
  assert.equal(empty.slot, "backup");
  assert.equal(empty.apiKey, null);
});

test("a saved key wins over the server secret on each track; odd switch values mean main", () => {
  assert.equal(pickOpenRouterKey({}, { OPENROUTER_API_KEY: MAIN_ENV }).apiKey, MAIN_ENV);
  assert.equal(pickOpenRouterKey({ openrouter_key_slot: "backup" }, { OPENROUTER_API_KEY_BACKUP: BACKUP_ENV }).apiKey, BACKUP_ENV);
  const both = pickOpenRouterKey({ openrouter_key_slot: "backup", openrouter_api_key_backup: BACKUP }, { OPENROUTER_API_KEY_BACKUP: BACKUP_ENV });
  assert.equal(both.apiKey, BACKUP);
  assert.equal(both.backupSource, "settings");
  for (const odd of ["BACKUP", "secondary", "1", ""]) {
    assert.equal(pickOpenRouterKey({ openrouter_key_slot: odd, openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP }, {}).apiKey, MAIN);
  }
});

// ---- Every caller goes through resolveLlmConfig ----

function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (!(name in modules)) throw new Error(`unexpected import ${name}`);
    return modules[name];
  }, exports);
  return exports;
}

function fakeDb(initial = {}) {
  const rows = { ...initial };
  const sql = async (strings, ...values) => {
    const text = strings.join("?");
    if (/^\s*select key, value from app_settings/.test(text)) return Object.entries(rows).map(([key, value]) => ({ key, value }));
    if (/delete from app_settings/.test(text)) { delete rows[values[0]]; return []; }
    if (/insert into app_settings/.test(text)) { rows[values[0]] = values[1]; return []; }
    throw new Error(`unexpected sql: ${text}`);
  };
  return { sql, rows };
}

const keyModule = require("../lib/openrouter-key.ts");
const settingsWith = (db) => load("lib/settings.ts", { ...require("./helpers/memberships-off.cjs"), "@/lib/db": { sql: db.sql }, "@/lib/openrouter-key": keyModule });
const route = (db, owner) =>
  load("app/api/settings/route.ts", {
    "next/server": require("next/server"),
    "@/lib/settings": settingsWith(db),
    "@/lib/token-owner": { ownerId: async () => owner },
    "@/lib/openrouter-key": keyModule,
  });
const post = (body) => new Request("http://x/api/settings", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

test("resolveLlmConfig hands every caller the key on the active track", async () => {
  const db = fakeDb({ llm_provider: "openrouter", openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP });
  const settings = settingsWith(db);
  assert.equal((await settings.resolveLlmConfig()).openRouterApiKey, MAIN);
  db.rows.openrouter_key_slot = "backup";
  const cfg = await settings.resolveLlmConfig();
  assert.equal(cfg.openRouterApiKey, BACKUP);
  assert.equal(cfg.openRouterKeySlot, "backup");
});

test("no OpenRouter caller reads the key env vars around the switch", () => {
  const { readdirSync } = require("node:fs");
  const files = ["lib", "app", "components"].flatMap(function walk(dir) {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(`${dir}/${e.name}`) : /\.tsx?$/.test(e.name) ? [`${dir}/${e.name}`] : [],
    );
  });
  for (const f of files) {
    if (f === "lib/openrouter-key.ts") continue;
    const src = readFileSync(f, "utf8");
    assert.ok(!/process\.env\.OPENROUTER_API_KEY(?!_)/.test(src), `${f} reads OPENROUTER_API_KEY directly`);
    assert.ok(!/OPENROUTER_API_KEY_BACKUP/.test(src), `${f} reads the backup key directly`);
    assert.ok(!/openrouter_api_key_backup/.test(src) || f.endsWith("settings.ts") || f.endsWith("route.ts") || f.endsWith("OpenRouterKeyTrack.tsx"), `${f} touches the backup setting`);
  }
});

test("the owner sees which track is live and masked hints, never a key", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP });
  const body = await (await route(db, "owner").GET()).json();
  assert.equal(body.openrouter_key_slot, "primary");
  assert.equal(body.openrouter_backup_key_set, true);
  assert.equal(body.openrouter_backup_key_source, "settings");
  const text = JSON.stringify(body);
  assert.ok(!text.includes(MAIN) && !text.includes(BACKUP));
});

test("swapping needs the owner, an explicit slot and confirm_swap", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN, openrouter_api_key_backup: BACKUP });
  assert.equal((await route(db, null).POST(post({ openrouter_key_slot: "backup", confirm_swap: true }))).status, 403);
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "backup" }))).status, 400);
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "spare", confirm_swap: true }))).status, 400);
  assert.equal(db.rows.openrouter_key_slot, undefined);
  // An ordinary settings save never moves the track.
  assert.equal((await route(db, "owner").POST(post({ provider: "openrouter", openrouter_model: "x/y" }))).status, 200);
  assert.equal(db.rows.openrouter_key_slot, undefined);

  const res = await route(db, "owner").POST(post({ openrouter_key_slot: "backup", confirm_swap: true }));
  assert.equal(res.status, 200);
  assert.equal((await res.json()).openrouter_key_slot, "backup");
  assert.equal(db.rows.openrouter_key_slot, "backup");
  assert.ok(db.rows.openrouter_key_slot_changed_at);

  const back = await route(db, "owner").POST(post({ openrouter_key_slot: "primary", confirm_swap: true }));
  assert.equal((await back.json()).openrouter_key_slot, "primary");
});

test("can't swap onto an empty track, or clear the key the site runs on", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN });
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "backup", confirm_swap: true }))).status, 409);
  assert.equal(db.rows.openrouter_key_slot, undefined);
  assert.equal((await route(db, "owner").POST(post({ clear_openrouter_api_key: true }))).status, 409);
  assert.equal(db.rows.openrouter_api_key, MAIN);

  assert.equal((await route(db, "owner").POST(post({ openrouter_api_key_backup: BACKUP }))).status, 200);
  assert.equal(db.rows.openrouter_api_key_backup, BACKUP);
  assert.equal(db.rows.openrouter_key_slot, undefined, "saving the backup leaves it locked");
  assert.equal((await route(db, "owner").POST(post({ openrouter_key_slot: "backup", confirm_swap: true }))).status, 200);
  assert.equal((await route(db, "owner").POST(post({ clear_openrouter_api_key_backup: true }))).status, 409);
  assert.equal((await route(db, "owner").POST(post({ clear_openrouter_api_key: true }))).status, 200, "the idle main key can be cleared");
});

test("a non-owner can't save or clear the backup key", async () => {
  const db = fakeDb({ openrouter_api_key: MAIN });
  assert.equal((await route(db, null).POST(post({ openrouter_api_key_backup: BACKUP }))).status, 403);
  assert.equal(db.rows.openrouter_api_key_backup, undefined);
});
